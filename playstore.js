/*
 * playstore.js — the Google Play side of appstore.js.
 *
 * On an Android device the download buttons go to Google Play instead of the
 * App Store, and the invite page hands the group code to the app through the
 * install referrer, so an invitee who installs from the link lands straight
 * in the group (the Android app reads `code`, `ref` and `sid` from it — the
 * same fields the invite URL carries).
 *
 * TO GO LIVE: flip `LAUNCHED` to true once the app is on sale in Google Play.
 * Until then Android visitors keep today's behaviour.
 */
(function (global) {
    'use strict';

    var PACKAGE = 'com.davidnguyen.cardioclowns';
    var LAUNCHED = false;

    function isAndroid(ua) {
        return /Android/i.test(ua || (global.navigator && global.navigator.userAgent) || '');
    }

    function isLive() { return LAUNCHED; }

    /**
     * The Play listing, with the campaign (and, for invites, the group code)
     * in the install referrer. Only the code's own alphabet is passed on.
     */
    function url(campaign, invite) {
        var referrer = ['utm_source=cardioclowns.com', 'utm_medium=web', 'utm_campaign=' + encodeURIComponent(campaign || 'web')];
        if (invite && /^[A-HJ-NP-Z2-9]{6}$/.test(invite.code || '')) {
            referrer.unshift('code=' + invite.code);
            if (invite.ref && /^[a-z0-9]{1,16}$/i.test(invite.ref)) referrer.push('ref=' + invite.ref);
            if (invite.sid && /^[A-Za-z0-9_-]{1,40}$/.test(invite.sid)) referrer.push('sid=' + invite.sid);
        }
        return 'https://play.google.com/store/apps/details?id=' + PACKAGE + '&referrer=' + encodeURIComponent(referrer.join('&'));
    }

    var PLAY_ICON = '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3.6 1.8c-.3.3-.5.8-.5 1.4v17.6c0 .6.2 1.1.5 1.4l.1.1 9.9-9.9v-.2L3.7 1.7l-.1.1zm13.3 13.3-3.3-3.3v-.2l3.3-3.3.1.1 3.9 2.2c1.1.6 1.1 1.7 0 2.3l-3.9 2.2-.1 0zm-.1.1L13.4 12 3.6 21.8c.4.4 1 .4 1.7.1l11.5-6.7m0-8.8L5.3 1.9c-.7-.4-1.3-.3-1.7.1L13.4 12l3.4-3.4z"/></svg>';

    /** Points a download button at Play: swaps the Apple glyph for the Play one, keeps the label. */
    function point(node, href) {
        if (!node) return;
        if (node.tagName !== 'A' && global.CCStore) return; // appstore.js turns spans into links when live
        node.href = href;
        var svg = node.querySelector('svg');
        if (svg) svg.outerHTML = PLAY_ICON;
    }

    /** Every [data-cc-campaign] button on the page, for Android visitors once live. */
    function wireLinks(root) {
        if (!isLive() || !isAndroid()) return;
        var nodes = (root || document).querySelectorAll('[data-cc-campaign]');
        Array.prototype.forEach.call(nodes, function (node) { point(node, url(node.getAttribute('data-cc-campaign'))); });
    }

    global.CCPlay = { isLive: isLive, isAndroid: isAndroid, url: url, point: point, wireLinks: wireLinks, PACKAGE: PACKAGE };
})(typeof window !== 'undefined' ? window : globalThis);
