<?php
/**
 * Plugin Name: DDLX Menu Express Lite
 * Description: Switch between the full WordPress admin menu and shortcuts to your favorite pages and dashboard widgets.
 * Version: 1.0.3
 * Requires at least: 6.4
 * Requires PHP: 8.1
 * Author: DDLX
 * Author URI: https://woofrance.fr/
 * License: GPL-3.0-or-later
 * License URI: https://www.gnu.org/licenses/gpl-3.0.html
 * Text Domain: ddlx-menu-express-lite
 */

namespace DDLX\MenuExpressLite;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

add_action( 'plugins_loaded', static function (): void {
	if ( defined( 'DDLX_MENU_EXPRESS_PRO_VERSION' ) || class_exists( '\\DDLX\\AdminMenu\\Admin', false ) ) {
		return;
	}

	require_once __DIR__ . '/includes/class-admin.php';

	Admin::register( __FILE__, '1.0.3' );
}, 20 );
