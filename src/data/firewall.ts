/**
 * A strict network: Google, video and social sites are out of reach. Real
 * networks block some of these and not others, so this list says nothing about
 * a particular company, school or country. Suffix match. Requests hang instead
 * of failing, because that is what a dropped connection looks like to a browser.
 */
export const FIREWALLED_HOSTS = [
  // Google
  'fonts.googleapis.com',
  'fonts.gstatic.com',
  'ajax.googleapis.com',
  'maps.googleapis.com',
  'maps.google.com',
  'www.google.com',
  'www.gstatic.com',
  'apis.google.com',
  'accounts.google.com',
  'translate.google.com',
  'googletagmanager.com',
  'google-analytics.com',
  'doubleclick.net',
  'firebaseio.com',
  'firebasestorage.googleapis.com',
  // Video
  'youtube.com',
  'youtube-nocookie.com',
  'ytimg.com',
  'vimeo.com',
  // Social
  'facebook.com',
  'facebook.net',
  'fbcdn.net',
  'instagram.com',
  'twitter.com',
  'x.com',
  'twimg.com',
  'tiktok.com',
  'reddit.com',
  'discord.com',
  'discordapp.com',
];

export const CAPTCHA_URL = /^https:\/\/(www\.google\.com|www\.gstatic\.com)\/recaptcha\//;
