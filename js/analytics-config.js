/* Frost Fire analytics vendor bootstrap config.
 * The Google tag (GA4 id below) is loaded directly by attribution.js, with the Google Ads id as a
 * second destination. The GTM container id is kept but not fetched (see loadGtmContainer).
 */
(function () {
  window.FrostFireAnalyticsConfig = {
    gtmId: 'GTM-5MTHDJX9',
    // false = do not fetch the GTM container. Checked 12/19: its only tag is the Google tag for
    // G-EE4GQB1MS5, which attribution.js already loads directly (GA4 was fetched twice).
    // Set true if tags, triggers or variables are added in GTM.
    loadGtmContainer: false,
    ga4MeasurementId: 'G-EE4GQB1MS5',
    // Google Ads account 251-537-1378 tag: sets the gclid cookie (conversion linker).
    // Conversions themselves are uploaded server-side (Booked job, Qualified lead).
    googleAdsId: 'AW-11546306477',
    clarityProjectId: 'wvxk34tp2b',
    enableCloudflareWebAnalytics: false,
    cloudflareBeaconToken: ''
  };
})();
