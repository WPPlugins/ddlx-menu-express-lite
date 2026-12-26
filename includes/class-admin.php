<?php

namespace DDLX\MenuExpressLite;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

final class Admin {
	private const HANDLE         = 'ddlx-menu-express-lite';
	private const ACTION         = 'ddlx_menu_express_lite_preference';
	private const DISMISS_ACTION = 'ddlx_menu_express_lite_dismiss_catalogue';
	private const DISMISS_OPTION = 'ddlx_menu_express_lite_catalogue_dismissed';
	// Keep the shared shortcut preferences when switching editions.
	private const META_KEY       = 'ddlx_admin_menu_';

	public static function register( string $plugin_file, string $version ): void {
		add_action( 'admin_menu', static function (): void {
			add_submenu_page(
				'index.php',
				__( 'My shortcuts', 'ddlx-menu-express-lite' ),
				__( 'My shortcuts', 'ddlx-menu-express-lite' ),
				'read',
				self::HANDLE,
				array( self::class, 'render_manager' )
			);
		} );
		add_action( 'admin_enqueue_scripts', static function ( string $hook_suffix ) use ( $plugin_file, $version ): void {
			if ( ! is_blog_admin() || ! current_user_can( 'read' ) ) {
				return;
			}

			add_filter( 'admin_body_class', static fn( string $classes ): string => $classes . ' ddlx-admin-menu-enabled' );
			wp_enqueue_style( self::HANDLE, plugins_url( 'assets/admin.css', $plugin_file ), array( 'dashicons' ), $version );
			wp_enqueue_script( self::HANDLE, plugins_url( 'assets/admin.js', $plugin_file ), array(), $version, true );
			if ( 'dashboard_page_' . self::HANDLE === $hook_suffix && self::show_catalogue() ) {
				wp_enqueue_script( self::HANDLE . '-catalogue', plugins_url( 'assets/catalogue.js', $plugin_file ), array( self::HANDLE ), $version, true );
			}
			add_action( 'admin_footer', array( self::class, 'script_settings' ) );
		} );
		add_action( 'wp_ajax_' . self::ACTION, array( self::class, 'save_preference' ) );
		add_action( 'wp_ajax_' . self::DISMISS_ACTION, array( self::class, 'dismiss_catalogue' ) );
	}

	public static function render_manager(): void {
		$show_catalogue = self::show_catalogue();
		?>
		<div class="wrap">
			<div class="ddlx-lite-layout<?php echo $show_catalogue ? ' ddlx-lite-with-catalogue' : ''; ?>">
				<div id="ddlx-admin-menu-manager" class="ddlx-admin-menu-manager"></div>
				<?php
				if ( $show_catalogue ) {
					self::render_catalogue();
				}
				?>
			</div>
			<noscript>
				<h1><?php esc_html_e( 'My shortcuts', 'ddlx-menu-express-lite' ); ?></h1>
				<p><?php esc_html_e( 'Enable JavaScript to manage your shortcuts.', 'ddlx-menu-express-lite' ); ?></p>
			</noscript>
		</div>
		<?php
	}

	private static function show_catalogue(): bool {
		return current_user_can( 'manage_options' ) && ! get_user_option( self::DISMISS_OPTION );
	}

	private static function render_catalogue(): void {
		$catalogue_url = str_starts_with( get_user_locale(), 'fr' ) ? 'https://woofrance.fr/' : 'https://woofrance.fr/en/';
		?>
		<aside class="ddlx-lite-catalogue" aria-labelledby="ddlx-lite-catalogue-title" data-action="<?php echo esc_attr( self::DISMISS_ACTION ); ?>" data-ajax-url="<?php echo esc_url( admin_url( 'admin-ajax.php' ) ); ?>" data-nonce="<?php echo esc_attr( wp_create_nonce( self::DISMISS_ACTION . '_' . get_current_blog_id() ) ); ?>">
			<button class="ddlx-lite-dismiss" type="button" aria-label="<?php esc_attr_e( 'Dismiss the WooFrance banner', 'ddlx-menu-express-lite' ); ?>">
				<span class="dashicons dashicons-no-alt" aria-hidden="true"></span>
			</button>
			<span class="ddlx-lite-catalogue-icon dashicons dashicons-admin-plugins" aria-hidden="true"></span>
			<h2 id="ddlx-lite-catalogue-title"><?php esc_html_e( 'WooFrance plugins', 'ddlx-menu-express-lite' ); ?></h2>
			<p><?php esc_html_e( 'Discover the extensions we build for WordPress and WooCommerce.', 'ddlx-menu-express-lite' ); ?></p>
			<a class="ddlx-lite-catalogue-link" href="<?php echo esc_url( $catalogue_url ); ?>" target="_blank" rel="noopener noreferrer">
				<span><?php esc_html_e( 'Explore the catalogue', 'ddlx-menu-express-lite' ); ?></span>
				<span class="dashicons dashicons-external" aria-hidden="true"></span>
				<span class="screen-reader-text"><?php esc_html_e( '(opens in a new tab)', 'ddlx-menu-express-lite' ); ?></span>
			</a>
			<p class="ddlx-lite-dismiss-status" role="status" hidden><?php esc_html_e( 'The banner could not be dismissed. Please try again.', 'ddlx-menu-express-lite' ); ?></p>
		</aside>
		<?php
	}

	public static function dismiss_catalogue(): void {
		if ( ! current_user_can( 'manage_options' ) || ! check_ajax_referer( self::DISMISS_ACTION . '_' . get_current_blog_id(), 'nonce', false ) ) {
			wp_send_json_error( null, 403 );
		}

		$saved = update_user_option( get_current_user_id(), self::DISMISS_OPTION, '1' );
		if ( ! $saved && ! get_user_option( self::DISMISS_OPTION ) ) {
			wp_send_json_error( null, 500 );
		}
		wp_send_json_success();
	}

	public static function script_settings(): void {
		$user_id = get_current_user_id();
		$screen  = get_current_screen();
		$widgets = get_user_meta( $user_id, self::meta_key( 'widgets' ), true );

		if ( $screen && 'dashboard' === $screen->id ) {
			$dashboard_widgets = self::dashboard_widgets();
			if ( $widgets !== $dashboard_widgets ) {
				update_user_meta( $user_id, self::meta_key( 'widgets' ), wp_slash( $dashboard_widgets ) );
			}
			$widgets = $dashboard_widgets;
		}

		$settings = self::preferences( $user_id ) + array(
			'ajaxUrl'       => admin_url( 'admin-ajax.php' ),
			'nonce'         => wp_create_nonce( self::ACTION . '_' . get_current_blog_id() ),
			'dashboardUrl'  => admin_url( 'index.php' ),
			'managerUrl'    => admin_url( 'index.php?page=' . self::HANDLE ),
			'widgets'       => is_array( $widgets ) ? $widgets : array(),
			'widgetsLoaded' => is_array( $widgets ),
			'labels'        => array(
				'full'                 => __( 'Full', 'ddlx-menu-express-lite' ),
				'simple'               => __( 'Simple', 'ddlx-menu-express-lite' ),
				'modeGroup'            => __( 'Admin menu view', 'ddlx-menu-express-lite' ),
				'manage'               => __( 'Manage shortcuts', 'ddlx-menu-express-lite' ),
				'managerTitle'         => __( 'My shortcuts', 'ddlx-menu-express-lite' ),
				'managerDescription'   => __( 'Choose which pages and widgets appear in the simple menu.', 'ddlx-menu-express-lite' ),
				'sourceTitle'          => __( 'Dashboard and menu', 'ddlx-menu-express-lite' ),
				'sourceDescription'    => __( 'Drag an item to Quick access or select Add.', 'ddlx-menu-express-lite' ),
				'shortcutsTitle'       => __( 'Quick access', 'ddlx-menu-express-lite' ),
				'shortcutsDescription' => __( 'Arrange shortcuts in the order they should appear.', 'ddlx-menu-express-lite' ),
				'dropHelp'             => __( 'Drop an item here to add your first shortcut.', 'ddlx-menu-express-lite' ),
				'openDashboard'        => __( 'Open the dashboard', 'ddlx-menu-express-lite' ),
				/* translators: %s: Menu item or dashboard widget title. */
				'moveUp'               => __( 'Move %s up', 'ddlx-menu-express-lite' ),
				/* translators: %s: Menu item or dashboard widget title. */
				'moveDown'             => __( 'Move %s down', 'ddlx-menu-express-lite' ),
				'addButton'            => __( 'Add', 'ddlx-menu-express-lite' ),
				'removeButton'         => __( 'Remove', 'ddlx-menu-express-lite' ),
				'addedButton'          => __( 'Added', 'ddlx-menu-express-lite' ),
				'drag'                 => __( 'Drag to move', 'ddlx-menu-express-lite' ),
				'search'               => __( 'Search the menu and widgets', 'ddlx-menu-express-lite' ),
				'navigation'           => __( 'Menus and submenus', 'ddlx-menu-express-lite' ),
				'widgets'              => __( 'Dashboard widgets', 'ddlx-menu-express-lite' ),
				'widgetHelp'           => __( 'Open the dashboard to load its widgets.', 'ddlx-menu-express-lite' ),
				'noResults'            => __( 'No items match your search.', 'ddlx-menu-express-lite' ),
				'noShortcuts'          => __( 'Add your first shortcuts', 'ddlx-menu-express-lite' ),
				/* translators: %s: Menu item or dashboard widget title. */
				'add'                  => __( 'Add %s to shortcuts', 'ddlx-menu-express-lite' ),
				/* translators: %s: Menu item or dashboard widget title. */
				'remove'               => __( 'Remove %s from shortcuts', 'ddlx-menu-express-lite' ),
				'saved'                => __( 'Changes saved.', 'ddlx-menu-express-lite' ),
				'saveError'            => __( 'Changes could not be saved. Please try again.', 'ddlx-menu-express-lite' ),
				/* translators: %d: Number of available shortcuts. */
				'shortcutCount'        => __( 'Shortcuts: %d', 'ddlx-menu-express-lite' ),
				'widgetHidden'         => __( 'This widget is unavailable. Check the dashboard Screen Options.', 'ddlx-menu-express-lite' ),
			),
		);

		wp_add_inline_script(
			self::HANDLE,
			'window.ddlxMenuExpressLite = ' . wp_json_encode( $settings, JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT ) . ';',
			'before'
		);
	}

	public static function save_preference(): void {
		if ( ! current_user_can( 'read' ) || ! check_ajax_referer( self::ACTION . '_' . get_current_blog_id(), 'nonce', false ) ) {
			wp_send_json_error( array( 'code' => 'forbidden' ), 403 );
		}

		$user_id   = get_current_user_id();
		$operation = self::post_string( 'operation' );
		$value     = self::post_string( 'value' );
		$id        = self::post_string( 'id' );

		if ( 'mode' === $operation && in_array( $value, array( 'full', 'simple' ), true ) ) {
			$key   = self::meta_key( 'mode' );
			$saved = update_user_meta( $user_id, $key, $value );
		} elseif ( 'shortcut' === $operation && in_array( $value, array( '0', '1' ), true ) && self::is_shortcut_id( $id ) ) {
			$key   = self::meta_key( 'shortcut_' . hash( 'sha256', $id ) );
			$value = '1' === $value ? $id : '';
			$saved = '' === $value ? delete_user_meta( $user_id, $key ) : update_user_meta( $user_id, $key, $value );
		} elseif ( 'order' === $operation ) {
			$key   = self::meta_key( 'order' );
			// phpcs:ignore WordPress.Security.ValidatedSanitizedInput.InputNotSanitized -- shortcut_order() validates each identifier without altering encoded menu URLs.
			$value = self::shortcut_order( $user_id, wp_unslash( $_POST['ids'] ?? array() ) );
			if ( null === $value ) {
				wp_send_json_error( array( 'code' => 'invalid_preference' ), 400 );
			}
			$saved = update_user_meta( $user_id, $key, $value );
		} else {
			wp_send_json_error( array( 'code' => 'invalid_preference' ), 400 );
		}

		// Metadata APIs return false if there is no change to write.
		if ( ! $saved && $value !== get_user_meta( $user_id, $key, true ) ) {
			wp_send_json_error( array( 'code' => 'save_failed' ), 500 );
		}

		wp_send_json_success( self::preferences( $user_id ) );
	}

	private static function preferences( int $user_id ): array {
		$prefix    = self::meta_key( 'shortcut_' );
		$shortcuts = array();
		foreach ( get_user_meta( $user_id ) as $key => $values ) {
			$id = $values[0] ?? '';
			if ( str_starts_with( $key, $prefix ) && is_string( $id ) && self::is_shortcut_id( $id ) ) {
				$shortcuts[] = $id;
			}
		}

		$order = get_user_meta( $user_id, self::meta_key( 'order' ), true );
		if ( is_array( $order ) ) {
			$shortcuts = array_values( array_unique( array_merge( array_intersect( $order, $shortcuts ), $shortcuts ) ) );
		}
		return array(
			'mode'      => 'simple' === get_user_meta( $user_id, self::meta_key( 'mode' ), true ) ? 'simple' : 'full',
			'shortcuts' => $shortcuts,
		);
	}

	private static function shortcut_order( int $user_id, $ids ): ?array {
		if ( ! is_array( $ids ) ) {
			return null;
		}
		foreach ( $ids as $id ) {
			if ( ! is_string( $id ) || ! self::is_shortcut_id( $id ) ) {
				return null;
			}
		}
		$existing = self::preferences( $user_id )['shortcuts'];
		return array_values( array_unique( array_merge( array_intersect( $ids, $existing ), $existing ) ) );
	}

	private static function dashboard_widgets(): array {
		global $wp_meta_boxes;

		$widgets = array();
		if ( has_action( 'welcome_panel' ) && current_user_can( 'edit_theme_options' ) ) {
			$widgets['welcome-panel'] = array(
				'id'    => 'welcome-panel',
				'label' => __( 'Welcome', 'ddlx-menu-express-lite' ),
			);
		}

		foreach ( array( 'normal', 'side', 'column3', 'column4' ) as $column ) {
			foreach ( array( 'high', 'sorted', 'core', 'default', 'low' ) as $priority ) {
				foreach ( $wp_meta_boxes['dashboard'][ $column ][ $priority ] ?? array() as $box ) {
					if ( ! is_array( $box ) ) {
						continue;
					}

					$id    = $box['id'] ?? null;
					$title = $box['title'] ?? null;
					if ( ( ! is_string( $id ) && ! is_int( $id ) ) || '' === (string) $id || ! is_string( $title ) || '' === $title ) {
						continue;
					}
					$id = (string) $id;

					// WordPress lets widgets pass objects and other values to their callbacks.
					$args     = $box['args'] ?? null;
					$basename = is_array( $args ) ? ( $args['__widget_basename'] ?? null ) : null;
					if ( is_string( $basename ) && '' !== $basename ) {
						$title = $basename;
					}
					if ( 'dashboard_quick_press' === $id && preg_match( '~<span class="hide-if-no-js">(.*?)</span>~s', $title, $visible_title ) ) {
						$title = $visible_title[1];
					}
					$label = trim( html_entity_decode( wp_strip_all_tags( $title, true ), ENT_QUOTES | ENT_HTML5, 'UTF-8' ) );
					if ( '' !== $label ) {
						$widgets[ $id ] = array(
							'id'    => $id,
						'label' => $label,
						);
					}
				}
			}
		}

		return array_values( $widgets );
	}

	private static function meta_key( string $suffix ): string {
		global $wpdb;

		return $wpdb->get_blog_prefix() . self::META_KEY . $suffix;
	}

	private static function is_shortcut_id( string $id ): bool {
		return strlen( $id ) <= 1024 && 1 === preg_match( '/\A[msw]:[A-Za-z0-9_.~%:-]+\z/', $id );
	}

	private static function post_string( string $key ): string {
		// phpcs:ignore WordPress.Security.NonceVerification.Missing, WordPress.Security.ValidatedSanitizedInput.InputNotSanitized -- Called after the AJAX nonce check. The caller compares codes or validates encoded shortcut IDs without alteration.
		return isset( $_POST[ $key ] ) && is_string( $_POST[ $key ] ) ? wp_unslash( $_POST[ $key ] ) : '';
	}
}
