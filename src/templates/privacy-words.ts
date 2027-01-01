/**
 * The privacy page's words (`notes/privacy-page.md` and build-log entry 82, in appspec-design). They say
 * what the site keeps, so a change to what it stores, counts, logs or sends changes them too, and
 * `changed` with them.
 */

/** Where people write to; forwarded to whoever runs the site. */
export const PRIVACY_EMAIL = "privacy@starting.place";

export interface PrivacySection {
  heading: string;
  /** Paragraphs, and lists of them. */
  body: readonly (string | readonly string[])[];
}

const SECTIONS: readonly PrivacySection[] = [
  {
    heading: "Visiting",
    body: [
      "We count page loads and how often apps are published, deployed and taken down, as daily totals. The counts hold nothing about you. Cloudflare, the company that runs our servers, handles your IP address to send you the page and to protect the site. We don’t log visits.",
    ],
  },
  {
    heading: "When something goes wrong",
    body: [
      "Our server notes the error, the time and the address that was asked for. The address of an app has its author’s handle in it. Your IP address is not noted. These notes are deleted within 7 days.",
    ],
  },
  {
    heading: "Making an app without signing in",
    body: ["Your app is saved in your browser, not with us. It stays until you clear it."],
  },
  {
    heading: "Signing in",
    body: [
      "You sign in on your own account’s server, and we never see your password. Your browser keeps the sign-in until you sign out. As you type your handle, what you type is sent to Bluesky’s public search for suggestions, and your handle is looked up at bsky.social.",
    ],
  },
  {
    heading: "Saving an app",
    body: ["While you are signed in, your app’s design is saved in your own account. Records there are public: anyone can read them."],
  },
  {
    heading: "Generating an app",
    body: [
      [
        "If you deploy it, we store its files, its name, your handle, your account’s ID and the permissions it asks for, so that we can serve it at its address. They are deleted when you delete the app.",
        "If it has new data types, we publish their descriptions from starting.place’s account. Each name has your handle in it. They are public and stay after you delete the app, because other apps may use them. Write to us to have one removed. Others on the network may have copied it by then.",
      ],
    ],
  },
  {
    heading: "Using an app someone made here",
    body: ["What you save in it goes to your own account, not to us. Its author decides what else it does."],
  },
  {
    heading: "Writing to us",
    body: ["If you email us, we keep your message and address for as long as we need them to answer you. Mail reaches us through Cloudflare and Gmail."],
  },
  {
    heading: "Other services",
    body: [
      "The builder asks some other services for things it shows you: the servers of your account and of component authors, the PLC directory, LexiStats, and Lexicon Garden through our server. A service your browser asks directly sees your IP address.",
    ],
  },
  {
    heading: "Why we may do this",
    body: [
      "We store what we need to deploy and publish the apps you ask us to. We keep error notes, and Cloudflare handles IP addresses, because we have a legitimate interest in keeping the site working and safe.",
    ],
  },
  {
    heading: "Your rights",
    body: [
      `You can ask to see, correct, move or delete what we hold about you, or object to or limit its use. Write to ${PRIVACY_EMAIL}. You can also complain to your country’s data protection authority.`,
    ],
  },
];

export const PRIVACY_WORDS = {
  /** The links to the page: under the opening card and the sign-in card, and in both menus. */
  link: "Privacy",
  heading: "Privacy",
  /** The browser tab's. */
  title: "Privacy · App Wizard",
  intro: [
    `starting.place is run by Jon Wilson. Questions and requests: ${PRIVACY_EMAIL}.`,
    "There are no ads, no tracking cookies and no visitor profiles here.",
  ],
  sections: SECTIONS,
  changed: "Last changed: December 31, 2026.",
} as const;
