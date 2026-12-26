(function () {
	'use strict';

	const banner = document.querySelector('.ddlx-lite-catalogue');
	const dismiss = banner && banner.querySelector('.ddlx-lite-dismiss');
	if (!dismiss) {
		return;
	}

	const status = banner.querySelector('.ddlx-lite-dismiss-status');
	dismiss.addEventListener('click', async function () {
		dismiss.disabled = true;
		status.hidden = true;

		try {
			const response = await fetch(banner.dataset.ajaxUrl, {
				method: 'POST',
				credentials: 'same-origin',
				body: new URLSearchParams({ action: banner.dataset.action, nonce: banner.dataset.nonce }),
			});
			if (!response.ok || !(await response.json()).success) {
				throw new Error('Dismissal could not be saved');
			}
		} catch (error) {
			dismiss.disabled = false;
			status.hidden = false;
			dismiss.focus();
			return;
		}

		banner.parentElement.classList.remove('ddlx-lite-with-catalogue');
		banner.remove();
		const heading = document.querySelector('#ddlx-admin-menu-manager h1');
		if (heading) {
			heading.tabIndex = -1;
			heading.focus({ preventScroll: true });
		}
	});
}());
