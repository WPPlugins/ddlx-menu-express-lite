(function () {
	'use strict';

	function init() {
		const config = window.ddlxMenuExpressLite;
		const menu = document.getElementById('adminmenu');
		const dashboard = document.getElementById('menu-dashboard');

		if (!config || !menu || !dashboard || dashboard.parentElement !== menu) {
			return;
		}

		const labels = config.labels;
		const manager = document.getElementById('ddlx-admin-menu-manager');
		const managerUrl = new URL(config.managerUrl, document.baseURI);
		const currentUrl = new URL(window.location.href);
		const dashboardLink = directChild(dashboard, 'a');
		const dashboardSubmenuClasses = [dashboard, dashboardLink].filter(function (node) {
			return node && node.classList.contains('wp-has-submenu');
		});
		const entries = new Map();
		const menuGroups = [];
		const widgetPins = [];
		const pending = [];
		const fragmentPrefix = '#ddlx-widget-';
		let committed = { mode: config.mode, shortcuts: new Set(config.shortcuts) };
		let state = committed;
		let hasSaveError = false;
		let activeWidget = null;
		let shortcutRows = [];
		let sidebarSignature = '';
		let managerView;
		let nextLocation;
		let restoreWidget;

		function node(tag, className, content) {
			const element = document.createElement(tag);
			if (className) {
				element.className = className;
			}
			if (content) {
				element.textContent = content;
			}
			return element;
		}

		function button(className, label) {
			const control = node('button', className, label);
			control.type = 'button';
			return control;
		}

		function dashicon(name, extraClass) {
			const icon = node('span', 'dashicons dashicons-' + name + (extraClass ? ' ' + extraClass : ''));
			icon.setAttribute('aria-hidden', 'true');
			return icon;
		}

		function directChild(parent, selector) {
			return Array.from(parent.children).find(function (child) {
				return child.matches(selector);
			});
		}

		function encodeKey(value) {
			return encodeURIComponent(value).replace(/[!'()*]/g, function (character) {
				return '%' + character.charCodeAt(0).toString(16).toUpperCase();
			});
		}

		function labelText(element) {
			const copy = element.cloneNode(true);
			copy.querySelectorAll('[aria-hidden="true"], .screen-reader-text, .hide-if-js, .postbox-title-action, .update-plugins, .awaiting-mod, .plugin-count, .count').forEach(function (part) {
				part.remove();
			});
			return copy.textContent.replace(/\s+/g, ' ').trim();
		}

		function linkUrl(link) {
			const href = link && link.getAttribute('href');
			if (!href || href.trim() === '#') {
				return null;
			}
			try {
				const url = new URL(href, document.baseURI);
				return url.protocol === 'https:' || url.protocol === 'http:' ? url : null;
			} catch (error) {
				return null;
			}
		}

		function canonicalUrl(url) {
			const canonical = new URL(url.href);
			['_wpnonce', '_ajax_nonce', '_wp_http_referer'].forEach(function (parameter) {
				canonical.searchParams.delete(parameter);
			});
			canonical.searchParams.sort();
			return (canonical.origin === window.location.origin ? '' : canonical.origin) +
				canonical.pathname + canonical.search + canonical.hash;
		}

		function register(entry) {
			if (entry.id.length > 1024 || !entry.label) {
				return false;
			}
			if (!entries.has(entry.id)) {
				entries.set(entry.id, entry);
			}
			return true;
		}

		function addWidgetPin(entryId, box) {
			const header = directChild(box, '.postbox-header');
			const control = button('ddlx-widget-pin');
			const icon = dashicon('star-empty');
			control.append(icon);
			control.addEventListener('click', function (event) {
				event.stopPropagation();
				toggleShortcut(entryId);
			});
			(header || box).insertBefore(control, (header && directChild(header, '.handle-actions')) || null);
			widgetPins.push({ entry: entries.get(entryId), control: control, icon: icon });
		}

		Array.from(menu.children).forEach(function (row) {
			if (row !== dashboard && row.id !== 'collapse-menu') {
				row.classList.add('ddlx-original');
			}

			const link = directChild(row, 'a');
			const name = link && link.querySelector('.wp-menu-name');
			if (!name) {
				return;
			}

			const url = linkUrl(link);
			const key = row.id || (url && canonicalUrl(url));
			if (!key) {
				return;
			}

			const title = labelText(name);
			const parentId = 'm:' + encodeKey(key);
			const group = { title: title, parent: null, children: [] };
			if (url && register({ id: parentId, label: title, menuLink: link, menuRow: row, url: url })) {
				group.parent = entries.get(parentId);
			}
			menuGroups.push(group);

			const submenu = directChild(row, '.wp-submenu');
			if (!submenu) {
				return;
			}
			Array.from(submenu.children).forEach(function (item) {
				const itemLink = directChild(item, 'a');
				const itemUrl = linkUrl(itemLink);
				if (!itemUrl) {
					return;
				}
				if (canonicalUrl(itemUrl) === canonicalUrl(managerUrl)) {
					return;
				}

				const id = 's:' + encodeKey(key) + ':' + encodeKey(canonicalUrl(itemUrl));
				const entry = { id: id, label: labelText(itemLink), context: title, menuLink: itemLink, menuRow: item, url: itemUrl };
				if (register(entry)) {
					if (!group.children.includes(entries.get(id))) {
						group.children.push(entries.get(id));
					}
				}
			});
		});

		const dashboardWidgets = findWidgetBoxes(document);
		const widgetsById = new Map(config.widgets.map(function (widget) {
			return [widget.id, widget.label];
		}));

		readWidgetBoxes(dashboardWidgets);
		registerWidgets();

		dashboardWidgets.forEach(function (box) {
			const id = 'w:' + encodeKey(box.id);
			if (entries.has(id)) {
				addWidgetPin(id, box);
			}
		});

		function findWidgetBoxes(root) {
			return Array.from(root.querySelectorAll('#dashboard-widgets .postbox[id], #welcome-panel'));
		}

		function readWidgetBoxes(boxes) {
			boxes.forEach(function (box) {
				const heading = box.querySelector('.hndle, h2');
				const title = heading && labelText(heading);
				if (title && !widgetsById.has(box.id)) {
					widgetsById.set(box.id, title);
				}
			});
		}

		function registerWidgets() {
			widgetsById.forEach(function (label, widgetId) {
				const id = 'w:' + encodeKey(widgetId);
				const url = new URL(config.dashboardUrl, document.baseURI);
				// WordPress also reads the fragment as a CSS selector on the dashboard.
				const fragmentId = encodeKey(widgetId).replace(/_/g, '%5F').replace(/\./g, '%2E').replace(/~/g, '%7E');
				url.hash = fragmentPrefix + fragmentId.replace(/%/g, '_');
				register({ id: id, label: label, widgetId: widgetId, url: url });
			});
		}

		const controls = node('li', 'ddlx-menu-controls');
		const modeSwitch = node('div', 'ddlx-switch');
		modeSwitch.setAttribute('role', 'group');
		modeSwitch.setAttribute('aria-label', labels.modeGroup);
		const modeButtons = new Map();
		[['simple', 'list-view'], ['full', 'menu']].forEach(function (choice) {
			const mode = choice[0];
			const control = button('ddlx-mode-button');
			control.dataset.mode = mode;
			control.title = labels[mode];
			control.append(dashicon(choice[1], 'ddlx-mode-icon'), node('span', 'ddlx-mode-label', labels[mode]));
			control.addEventListener('click', function () {
				if (state.mode !== mode) {
					enqueue({ operation: 'mode', value: mode });
				}
			});
			modeSwitch.append(control);
			modeButtons.set(mode, control);
		});

		const manage = node('a', 'ddlx-manage-button');
		manage.href = managerUrl.href;
		manage.title = labels.manage;
		manage.append(dashicon('admin-settings'), node('span', 'screen-reader-text', labels.manage));
		if (canonicalUrl(currentUrl) === canonicalUrl(managerUrl)) {
			manage.setAttribute('aria-current', 'page');
		}
		manage.addEventListener('click', waitForSave);
		const sidebarFeedback = node('span', 'screen-reader-text');
		sidebarFeedback.setAttribute('role', 'status');
		controls.append(modeSwitch, manage, sidebarFeedback);
		dashboard.before(controls);

		function normalize(text) {
			return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
		}

		function visibleShortcuts() {
			return Array.from(state.shortcuts).filter(function (id) { return entries.has(id); });
		}

		function createManager() {
			const header = node('header', 'ddlx-manager-header');
			header.append(node('h1', '', labels.managerTitle), node('p', '', labels.managerDescription));
			const grid = node('div', 'ddlx-manager-grid');
			const source = node('section', 'ddlx-manager-panel ddlx-source-panel');
			const target = node('section', 'ddlx-manager-panel ddlx-shortcuts-panel');
			const sourceHeading = panelHeading(labels.sourceTitle, labels.sourceDescription);
			const targetHeading = panelHeading(labels.shortcutsTitle, labels.shortcutsDescription);
			const count = node('span', 'ddlx-count');
			targetHeading.append(count);
			const searchLabel = node('label', 'ddlx-search');
			const search = node('input');
			search.type = 'search';
			search.placeholder = labels.search;
			searchLabel.append(node('span', 'screen-reader-text', labels.search), dashicon('search'), search);
			const sourceList = node('div', 'ddlx-source-list');
			const selectedList = node('ol', 'ddlx-selected-list');
			const empty = node('li', 'ddlx-list-empty', labels.dropHelp || labels.noShortcuts);
			const feedback = node('div', 'ddlx-manager-feedback');
			feedback.setAttribute('role', 'status');
			source.append(sourceHeading, searchLabel, sourceList);
			target.append(targetHeading, selectedList);
			grid.append(source, target);
			manager.append(header, feedback, grid);

			let selectedSignature;
			let dragging;
			let dropPosition;
			const sourceButtons = new Map();

			function panelHeading(title, description) {
				const heading = node('header', 'ddlx-panel-heading');
				const copy = node('div');
				copy.append(node('h2', '', title), node('p', '', description));
				heading.append(copy);
				return heading;
			}

			function action(className, label, entry, callback, icon) {
				const control = button('button ' + className, icon ? '' : label);
				control.dataset.action = className;
				control.setAttribute('aria-label', label.replace('%s', entry.label));
				if (icon) {
					control.title = label.replace('%s', entry.label);
					control.append(dashicon(icon));
				}
				control.addEventListener('click', callback);
				return control;
			}

			function rowFor(entry, tag, selected, index, length) {
				const row = node(tag, 'ddlx-entry-row');
				row.dataset.entryId = entry.id;
				row.draggable = true;
				row.addEventListener('dragstart', function (event) {
					dragging = entry.id;
					row.classList.add('is-dragging');
					target.classList.add('is-drop-target');
					event.dataTransfer.effectAllowed = selected ? 'move' : 'copyMove';
					event.dataTransfer.setData('text/plain', entry.id);
				});
				row.addEventListener('dragend', function () {
					row.classList.remove('is-dragging');
					clearDrop();
				});
				const handle = dashicon('move', 'ddlx-entry-handle');
				handle.title = labels.drag;
				const nativeIcon = entry.menuLink && entry.menuLink.querySelector('.wp-menu-image');
				const nativeDashicon = nativeIcon && Array.from(nativeIcon.classList).find(function (className) {
					return className.startsWith('dashicons-') && className !== 'dashicons-before';
				});
				const icon = nativeDashicon ? nativeDashicon.slice('dashicons-'.length) :
					(entry.widgetId ? 'screenoptions' : (entry.context ? 'arrow-right-alt2' : 'admin-links'));
				const name = node('span', 'ddlx-entry-name', entry.label);
				if (selected && entry.context) {
					name.append(node('small', '', entry.context));
				}
				const actions = node('div', 'ddlx-entry-actions');
				row.append(handle, dashicon(icon, 'ddlx-entry-icon'), name, actions);

				if (!selected) {
					const add = action('ddlx-entry-add', labels.addButton, entry, function () {
						if (!state.shortcuts.has(entry.id)) {
							toggleShortcut(entry.id);
						}
					});
					actions.append(add);
					sourceButtons.set(entry.id, { control: add, row: row });
					return row;
				}

				[-1, 1].forEach(function (direction) {
					const limit = direction === -1 ? index === 0 : index === length - 1;
					const move = action('ddlx-entry-move', direction === -1 ? labels.moveUp : labels.moveDown, entry, function () {
						if (!limit) {
							moveTo(entry.id, index + direction);
						}
					}, direction === -1 ? 'arrow-up-alt2' : 'arrow-down-alt2');
					move.dataset.action = direction === -1 ? 'up' : 'down';
					move.setAttribute('aria-disabled', String(limit));
					actions.append(move);
				});
				const remove = action('ddlx-entry-remove', labels.removeButton, entry, function () {
					toggleShortcut(entry.id);
				});
				remove.setAttribute('aria-label', labels.remove.replace('%s', entry.label));
				actions.append(remove);
				return row;
			}

			function renderSource() {
				const activeRow = document.activeElement.closest('.ddlx-entry-row');
				const focusedId = sourceList.contains(activeRow) ? activeRow.dataset.entryId : null;
				const query = normalize(search.value.trim());
				const matches = function (text) { return normalize(text).includes(query); };
				const navigation = node('section', 'ddlx-entry-section');
				navigation.append(node('h3', '', labels.navigation));
				sourceButtons.clear();
				menuGroups.forEach(function (group) {
					const parentMatches = matches(group.title);
					const children = group.children.filter(function (entry) { return parentMatches || matches(entry.label); });
					if (!(group.parent && parentMatches) && !children.length) {
						return;
					}
					const container = node('div', 'ddlx-entry-group');
					container.append(group.parent ? rowFor(group.parent, 'div', false) : node('h4', '', group.title));
					if (children.length) {
						const list = node('ul', 'ddlx-entry-children');
						children.forEach(function (entry) { list.append(rowFor(entry, 'li', false)); });
						container.append(list);
					}
					navigation.append(container);
				});
				sourceList.replaceChildren();
				if (navigation.children.length > 1) {
					sourceList.append(navigation);
				}
				const widgets = node('section', 'ddlx-entry-section');
				widgets.append(node('h3', '', labels.widgets));
				const widgetList = node('div', 'ddlx-entry-group');
				entries.forEach(function (entry) {
					if (entry.widgetId && (matches(entry.label) || matches(labels.widgets))) {
						widgetList.append(rowFor(entry, 'div', false));
					}
				});
				if (widgetList.children.length) {
					widgets.append(widgetList);
					sourceList.append(widgets);
				} else if (!query && !widgetsById.size && labels.widgetHelp) {
					const help = node('p', 'ddlx-list-empty', labels.widgetHelp + ' ');
					const link = node('a', '', labels.openDashboard);
					link.href = config.dashboardUrl;
					help.append(link);
					widgets.append(help);
					sourceList.append(widgets);
				}
				if (!sourceList.children.length) {
					sourceList.append(node('p', 'ddlx-list-empty', labels.noResults));
				}
				renderManager();
				if (focusedId && sourceButtons.has(focusedId)) {
					sourceButtons.get(focusedId).control.focus({ preventScroll: true });
				}
			}

			function renderManager() {
				sourceButtons.forEach(function (controls, id) {
					const selected = state.shortcuts.has(id);
					const text = selected ? labels.addedButton : labels.addButton;
					controls.control.textContent = text;
					controls.control.setAttribute('aria-label', selected ? text + ' · ' + entries.get(id).label : labels.add.replace('%s', entries.get(id).label));
					controls.control.setAttribute('aria-disabled', String(selected));
					controls.row.classList.toggle('is-selected', selected);
				});
				const selected = visibleShortcuts();
				const signature = JSON.stringify(selected);
				if (signature === selectedSignature) {
					return;
				}
				selectedSignature = signature;
				const active = document.activeElement;
				const activeRow = active.closest('.ddlx-entry-row');
				const focusedIndex = Array.from(selectedList.children).indexOf(activeRow);
				const focusedId = focusedIndex >= 0 ? activeRow.dataset.entryId : null;
				const focusedAction = active.dataset.action;
				selectedList.replaceChildren();
				selected.forEach(function (id, index) {
					selectedList.append(rowFor(entries.get(id), 'li', true, index, selected.length));
				});
				if (!selected.length) {
					selectedList.append(empty);
				}
				count.textContent = labels.shortcutCount.replace('%d', String(selected.length));
				if (focusedId) {
					const row = Array.from(selectedList.children).find(function (candidate) {
						return candidate.dataset.entryId === focusedId;
					}) || (selected.length && selectedList.children[Math.min(focusedIndex, selected.length - 1)]);
					const control = row ? row.querySelector('[data-action="' + focusedAction + '"]') : targetHeading.querySelector('h2');
					if (control) {
						if (!row) {
							control.tabIndex = -1;
						}
						control.focus({ preventScroll: true });
					}
				}
			}

			function moveTo(id, index) {
				const previous = visibleShortcuts();
				const ordered = previous.filter(function (key) { return key !== id; });
				ordered.splice(index, 0, id);
				const isNew = !state.shortcuts.has(id);
				if (isNew) {
					toggleShortcut(id);
				}
				if (isNew || JSON.stringify(ordered) !== JSON.stringify(previous)) {
					enqueue({ operation: 'order', ids: ordered });
				}
			}

			function clearDrop() {
				dragging = null;
				target.classList.remove('is-drop-target');
				target.querySelectorAll('.is-drop-before, .is-drop-after').forEach(function (row) {
					row.classList.remove('is-drop-before', 'is-drop-after');
				});
			}

			target.addEventListener('dragover', function (event) {
				if (!dragging) {
					return;
				}
				event.preventDefault();
				event.dataTransfer.dropEffect = state.shortcuts.has(dragging) ? 'move' : 'copy';
				target.querySelectorAll('.is-drop-before, .is-drop-after').forEach(function (row) {
					row.classList.remove('is-drop-before', 'is-drop-after');
				});
				const row = event.target.closest('.ddlx-entry-row');
				dropPosition = visibleShortcuts().filter(function (id) { return id !== dragging; }).length;
				if (!row || !selectedList.contains(row)) {
					return;
				}
				const bounds = row.getBoundingClientRect();
				const after = event.clientY > bounds.top + bounds.height / 2;
				row.classList.add(after ? 'is-drop-after' : 'is-drop-before');
				const rows = visibleShortcuts();
				dropPosition = rows.indexOf(row.dataset.entryId) + (after ? 1 : 0);
				if (rows.indexOf(dragging) >= 0 && rows.indexOf(dragging) < dropPosition) {
					dropPosition--;
				}
			});
			target.addEventListener('drop', function (event) {
				if (!dragging) {
					return;
				}
				event.preventDefault();
				moveTo(dragging, dropPosition);
				clearDrop();
			});
			search.addEventListener('input', renderSource);
			renderSource();

			return { render: renderManager, renderSource: renderSource, feedback: feedback };
		}

		function toggleShortcut(id) {
			enqueue({ operation: 'shortcut', id: id, value: state.shortcuts.has(id) ? '0' : '1' });
		}

		function renderWidgetPins() {
			widgetPins.forEach(function (pin) {
				const pressed = state.shortcuts.has(pin.entry.id);
				const message = (pressed ? labels.remove : labels.add).replace('%s', pin.entry.label);
				pin.control.setAttribute('aria-pressed', String(pressed));
				pin.control.title = message;
				pin.control.setAttribute('aria-label', message);
				pin.icon.classList.toggle('dashicons-star-filled', pressed);
				pin.icon.classList.toggle('dashicons-star-empty', !pressed);
			});
		}

		function renderSidebar() {
			const simplified = state.mode === 'simple';
			menu.classList.toggle('ddlx-simple', simplified);
			dashboardSubmenuClasses.forEach(function (element) {
				element.classList.toggle('wp-has-submenu', !simplified);
			});
			modeButtons.forEach(function (control, mode) {
				control.setAttribute('aria-pressed', String(mode === state.mode));
			});
			const selectedIds = simplified ? visibleShortcuts() : [];
			const signature = JSON.stringify([simplified, activeWidget, selectedIds]);
			if (signature === sidebarSignature) {
				return;
			}
			sidebarSignature = signature;
			shortcutRows.forEach(function (row) { row.remove(); });
			shortcutRows = [];
			if (!simplified) {
				return;
			}

			const selected = selectedIds.map(function (id) { return entries.get(id); });
			const current = selected.find(function (entry) {
				return entry.widgetId && entry.widgetId === activeWidget;
			}) || selected.find(function (entry) {
				return entry.menuLink && (entry.menuLink.hasAttribute('aria-current') || entry.menuLink.classList.contains('current'));
			}) || selected.find(function (entry) {
				return entry.menuRow && entry.menuRow.classList.contains('wp-has-current-submenu');
			});
			const rows = document.createDocumentFragment();
			selected.forEach(function (entry) {
				const row = node('li', 'ddlx-shortcut menu-top');
				const link = node('a', 'menu-top');
				link.href = entry.url.href;
				link.title = entry.context ? entry.context + ' › ' + entry.label : entry.label;
				link.addEventListener('click', waitForSave);
				if (entry.widgetId) {
					link.addEventListener('click', function (event) {
						if (!event.defaultPrevented && window.location.href === link.href) {
							visitWidget();
						}
					});
				}
				if (entry.menuLink && entry.menuLink.getAttribute('target')) {
					link.target = entry.menuLink.target;
					link.rel = entry.menuLink.rel;
					if (link.target === '_blank') {
						link.relList.add('noopener');
					}
				}
				if (entry === current) {
					row.classList.add('current');
					link.classList.add('current');
					link.setAttribute('aria-current', 'page');
				}
				const nativeIcon = entry.menuLink && entry.menuLink.querySelector('.wp-menu-image');
				const icon = nativeIcon ? nativeIcon.cloneNode(true) : node('div', 'wp-menu-image dashicons-before dashicons-' + (entry.widgetId ? 'screenoptions' : 'arrow-right-alt2'));
				icon.removeAttribute('id');
				icon.setAttribute('aria-hidden', 'true');
				link.append(icon, node('div', 'wp-menu-name', entry.label));
				row.append(link);
				rows.append(row);
				shortcutRows.push(row);
			});
			if (!selected.length && labels.noShortcuts) {
				const empty = node('li', 'ddlx-empty-shortcuts', labels.noShortcuts);
				rows.append(empty);
				shortcutRows.push(empty);
			}
			dashboard.after(rows);
		}

		function renderState() {
			state = { mode: committed.mode, shortcuts: new Set(committed.shortcuts) };
			pending.forEach(function (update) {
				if (update.operation === 'mode') {
					state.mode = update.value;
				} else if (update.operation === 'order') {
					const order = update.ids.filter(function (id) { return state.shortcuts.has(id); });
					const moved = new Set(order);
					let index = 0;
					state.shortcuts = new Set(Array.from(state.shortcuts, function (id) {
						return moved.has(id) ? order[index++] : id;
					}));
				} else if (update.value === '1') {
					state.shortcuts.add(update.id);
				} else {
					state.shortcuts.delete(update.id);
				}
			});
			renderWidgetPins();
			renderSidebar();
			if (managerView) {
				managerView.render();
			}
		}

		function announce(message, isError) {
			sidebarFeedback.className = isError && !managerView ? 'ddlx-sidebar-notice' : 'screen-reader-text';
			sidebarFeedback.textContent = managerView ? '' : message;
			if (managerView) {
				managerView.feedback.textContent = message;
				managerView.feedback.classList.toggle('is-error', isError);
			}
		}

		function enqueue(update) {
			pending.push(update);
			renderState();
			if (pending.length === 1) {
				hasSaveError = false;
				announce('', false);
				savePending();
			}
		}

		function waitForSave(event) {
			const link = event.currentTarget;
			if (!pending.length || event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey ||
				event.altKey || event.shiftKey || (link.target && link.target !== '_self')) {
				return;
			}
			event.preventDefault();
			nextLocation = link.href;
		}

		async function savePending() {
			while (pending.length) {
				const update = pending[0];
				const body = new URLSearchParams({
					action: 'ddlx_menu_express_lite_preference',
					nonce: config.nonce,
					operation: update.operation,
				});
				if (update.value) {
					body.set('value', update.value);
				}
				if (update.id) {
					body.set('id', update.id);
				}
				if (update.ids) {
					update.ids.forEach(function (id) { body.append('ids[]', id); });
				}
				try {
					const response = await fetch(config.ajaxUrl, {
						method: 'POST', body: body, credentials: 'same-origin', keepalive: body.toString().length < 60000,
					});
					const result = await response.json();
					if (!response.ok || !result.success || !result.data || !Array.isArray(result.data.shortcuts)) {
						throw new Error('Preference save failed');
					}
					committed = { mode: result.data.mode, shortcuts: new Set(result.data.shortcuts) };
				} catch (error) {
					hasSaveError = true;
					announce(labels.saveError, true);
				}
				pending.shift();
				renderState();
			}
			if (!hasSaveError) {
				announce(labels.saved, false);
				if (nextLocation) {
					if (nextLocation === window.location.href && window.location.hash.startsWith(fragmentPrefix)) {
						visitWidget();
					} else {
						window.location.assign(nextLocation);
					}
				}
			}
			nextLocation = null;
		}

		function visitWidget() {
			if (restoreWidget) {
				restoreWidget();
				restoreWidget = null;
			}
			if (activeWidget) {
				const previous = document.getElementById(activeWidget);
				if (previous) {
					previous.classList.remove('ddlx-widget-target');
				}
			}
			activeWidget = null;
			if (!window.location.hash.startsWith(fragmentPrefix)) {
				return;
			}
			try {
				activeWidget = decodeURIComponent(window.location.hash.slice(fragmentPrefix.length).replace(/_/g, '%'));
			} catch (error) {
				return;
			}
			const target = dashboardWidgets.find(function (box) {
				return box.id === activeWidget;
			});
			if (!target || !target.getClientRects().length) {
				announce(labels.widgetHidden, true);
				return;
			}
			if (sidebarFeedback.textContent === labels.widgetHidden) {
				announce('', false);
			}
			if (target.classList.contains('closed')) {
				openWidgetTemporarily(target);
			}
			target.classList.add('ddlx-widget-target');
			const focusTarget = target.querySelector('.hndle, h2') || target;
			if (!focusTarget.hasAttribute('tabindex')) {
				focusTarget.tabIndex = -1;
			}
			focusTarget.focus({ preventScroll: true });
			target.scrollIntoView({ block: 'start' });
		}

		function openWidgetTemporarily(target) {
			const toggle = target.querySelector('.handlediv');
			const expanded = toggle && toggle.getAttribute('aria-expanded');
			target.classList.remove('closed');
			if (toggle) {
				toggle.setAttribute('aria-expanded', 'true');
			}
			// A later manual toggle should keep WordPress in control of the widget state.
			function followNativeToggle(event) {
				if (event.target.closest('.handlediv, .hndle')) {
					target.removeEventListener('click', followNativeToggle, true);
					restoreWidget = null;
				}
			}
			target.addEventListener('click', followNativeToggle, true);
			restoreWidget = function () {
				target.removeEventListener('click', followNativeToggle, true);
				target.classList.add('closed');
				if (toggle && expanded !== null) {
					toggle.setAttribute('aria-expanded', expanded);
				} else if (toggle) {
					toggle.removeAttribute('aria-expanded');
				}
			};
		}

		async function discoverWidgets() {
			try {
				const dashboardPage = new URL(config.dashboardUrl, document.baseURI);
				if (dashboardPage.origin !== window.location.origin) {
					return;
				}
				const response = await fetch(dashboardPage.href, { mode: 'same-origin', credentials: 'same-origin' });
				if (!response.ok) {
					return;
				}
				const dashboardDocument = new DOMParser().parseFromString(await response.text(), 'text/html');
				readWidgetBoxes(findWidgetBoxes(dashboardDocument));
				registerWidgets();
				managerView.renderSource();
				renderSidebar();
			} catch (error) {
				// The source panel keeps its link to the dashboard if discovery is unavailable.
			}
		}

		window.addEventListener('hashchange', function () {
			visitWidget();
			renderSidebar();
		});
		if (manager) {
			managerView = createManager();
			if (!config.widgetsLoaded) {
				discoverWidgets();
			}
		}
		visitWidget();
		renderState();
	}

	if (document.readyState === 'loading') {
		document.addEventListener('DOMContentLoaded', init);
	} else {
		init();
	}
}());
