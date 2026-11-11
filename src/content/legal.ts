// Legal pages. Mirrors the "Bookshelf Legal Pack" doc. Edit OWNER below to fill
// in the placeholders (LinkedIn, address, effective date) once they're final.

export const OWNER = {
  name: 'Ravi Kant Bhagat',
  email: 'ravikantbhagat997@gmail.com',
  linkedin: '', // e.g. https://www.linkedin.com/in/your-handle
  address: 'Bengaluru, Karnataka, India', // add full correspondence address before launch
  appName: 'Bookshelf',
  effective: '11 November 2026',
}

const A = OWNER.appName
const linkedinLine = OWNER.linkedin ? `[${OWNER.linkedin}](${OWNER.linkedin})` : 'Coming soon'

export const LEGAL: Record<string, { title: string; body: string }> = {
  terms: {
    title: 'Terms of Service',
    body: `Effective: ${OWNER.effective}

**1. Who we are.** ${A} ("the App") is owned and operated solely by ${OWNER.name}, an individual based in Bengaluru, Karnataka, India ("I", "me", "the Owner"). All rights in the App, including its name, logo, design, code, content and data compilations, belong to the Owner. Contact: ${OWNER.email}.

**2. Agreeing to these terms.** By creating an account or using the App, you agree to these Terms and the Privacy Policy. If you do not agree, do not use the App.

**3. Eligibility.** You must be at least 18 years old. By signing up you confirm that you are.

**4. Your account.** You must give accurate details (name, email and phone number; a LinkedIn profile link is optional) and keep your login secure. You are responsible for activity on your account. Tell me at once if you suspect misuse.

**5. Books you upload.**
- You may upload only books you have the right to use: books you own in DRM-free form, public-domain works, or works you created or are licensed to use.
- Your uploads stay private to your account. They are never shown to other users.
- You keep all rights in your uploads. You give the Owner a limited licence to store, process and display them to you, and to run the App's features on them (reading, bookmarks, summaries, questions and answers, audio). This licence ends when you delete the book or your account.
- Do not upload pirated, DRM-stripped or unlawful material. See the Copyright and Takedown Policy.

**6. The Owner's library.** Books the Owner places in the shared library are offered for personal reading inside the App only. You may not download, copy, redistribute or resell them.

**7. AI features.** Summaries, answers and audio are generated automatically and can be incomplete or wrong. They help you understand a book; they do not replace it, and they are not professional (legal, medical, financial or other) advice.

**8. Acceptable use.** You must not: break the law; infringe anyone's rights; attempt to access other users' data or the App's systems without permission; scrape, reverse-engineer or overload the App; or use it to build a competing service.

**9. Free and paid plans.** Some features may have usage limits or require payment. Prices, limits and refund terms will be shown before you pay. I may change plans with reasonable notice.

**10. Suspension and termination.** You can permanently delete your account at any time from the Account page. I may suspend or close accounts that breach these Terms, especially for copyright infringement, after notice where practical.

**11. Availability.** The App is provided "as is". I work to keep it running and your data safe, but I do not guarantee it will be uninterrupted or error-free. Keep your own copies of your books.

**12. Limitation of liability.** To the extent the law allows, the Owner is not liable for indirect or consequential losses. Total liability for any claim is limited to the amount you paid for the App in the 12 months before the claim, or ₹1,000 if you paid nothing.

**13. Changes.** I may update these Terms. Material changes will be notified in the App or by email at least 15 days before they take effect.

**14. Governing law.** These Terms are governed by the laws of India. Courts in Bengaluru, Karnataka have exclusive jurisdiction.

**15. Contact and grievances.** See the [Contact](/contact) page.`,
  },

  privacy: {
    title: 'Privacy Policy',
    body: `Effective: ${OWNER.effective}

${OWNER.name}, sole owner of ${A}, is the Data Fiduciary for your personal data under India's Digital Personal Data Protection Act, 2023. This policy says what I collect, why, who sees it, and how you control it.

## What I collect and why
- **Account details:** name, email, phone number, an optional LinkedIn profile link, and your password (stored only as a one-way scrambled hash that nobody, including me, can read), to create your account, log you in and contact you about it.
- **Your books:** files you upload, their titles, authors and genres, to store and show them to you and run the App's features.
- **Reading activity:** books opened, pages read, time spent, bookmarks, likes, ratings and any reports you send, to resume where you left off, show your progress and improve the library.
- **AI and audio requests:** questions you ask, summaries and audio generated, to answer you and keep results so you don't wait twice.
- **Device and log data:** device type, app version, IP address, error logs, for security, fixing bugs and preventing abuse.

I do not sell your data, and I do not use it for third-party advertising.

## What the Owner can see
I run an owner dashboard to manage the App. It shows each user's name, email, phone number, LinkedIn link (if given), sign-up date, time spent in the App, and which books they read, like or abandon, including the titles of books they upload. I use this only to run, support and improve the App. I do not open or read the contents of your private uploads unless you ask me to for support, or the law requires it.

## Who processes data for me
Trusted service providers process data only on my instructions: Cloudflare (hosting, database and file storage), Anthropic (AI summaries and answers, when those features launch) and a text-to-speech provider (audio, when it launches). Book text is sent to the AI or audio provider only when you use those features. Some providers may store data outside India; I transfer data only where Indian law allows.

**Read-aloud.** The Listen feature uses the voices built into your own device and browser. Bookshelf does not send your book's text anywhere for this. Some browser voices, such as Microsoft Edge's "natural" voices, are processed online by the browser maker under their own privacy terms; device voices work offline.

## Consent
By signing up you consent to this processing for the purposes above. You can withdraw consent at any time by deleting your account on the Account page or emailing me. Withdrawing stops future processing; it does not undo processing already done.

## How long I keep it
Account data and books are kept while your account is active. When you delete your account, your personal data and uploads are erased immediately from the live system, and from backups within 30 days, except security logs, which I keep for at least one year as required by law, and anything I must keep for legal reasons.

## Your rights
You can ask to see a summary of your data, correct or update it, erase it, and nominate someone to exercise your rights if you die or become incapacitated. Email ${OWNER.email} and I will respond within the legal time limit. You may also complain to the Data Protection Board of India.

## Security
Data is encrypted in transit and at rest, book files are never publicly accessible, logins are rate-limited, access is limited to the Owner, and owner actions are logged. If a breach affects your data, I will tell you without delay and report it to the Data Protection Board within 72 hours, as required.

## Children
The App is for adults (18+). If I learn a child has signed up, I will delete the account.

## Changes
I will notify you in the App or by email before material changes take effect.`,
  },

  copyright: {
    title: 'Copyright and Takedown Policy',
    body: `${A} respects copyright under India's Copyright Act, 1957 and removes infringing material quickly when notified.

- **Private shelves.** Each user's uploads are visible only to that user. The App does not let users share, publish or sell uploaded books.
- **The Owner's library.** Books the Owner adds to the shared library are public-domain, the Owner's own work, or used with the rights holder's permission.

## Reporting infringement
Email ${OWNER.email} with the subject "Copyright notice" and include:
1. Your name, contact details, and your relationship to the work (author, publisher or authorised agent)
2. The title of the work and proof that you own or represent it
3. Where it appears in the App, as precisely as you can
4. A statement that you believe in good faith the use is not authorised, and that your notice is accurate

## What happens next
Signed-in readers can also use the "Report this book" button on any shared-library book; it is hidden from everyone straight away. I acknowledge notices within 24 hours, disable access to the material while I review it, and decide within 15 days. The user who uploaded it is told and may respond.

## Repeat infringers
Accounts that upload infringing material more than once will be closed.`,
  },

  contact: {
    title: 'Grievance Officer and Contact',
    body: `The Owner, ${OWNER.name}, handles all privacy, copyright and account complaints personally.

- **Grievance Officer:** ${OWNER.name}, Owner
- **Email:** [${OWNER.email}](mailto:${OWNER.email})
- **LinkedIn:** ${linkedinLine}
- **Address:** ${OWNER.address}

Complaints are acknowledged within 24 hours and resolved within 15 days. If you are not satisfied with the outcome on a personal-data matter, you may approach the Data Protection Board of India.`,
  },

  about: {
    title: 'About the Owner',
    body: `**${OWNER.name}**, Founder and owner, ${A}

I built ${A} because I learn best from books, and I wanted one place to read, understand and listen to them on my own time.

My career started in hospitality: I studied Hospitality Management at NSHM Knowledge Campus and worked at ITC Hotels, IHCL and Awfis, where I learned what good service feels like. I moved into B2B tech sales and now lead a sales development team, working with global SaaS buyers every day.

- **Email:** [${OWNER.email}](mailto:${OWNER.email})
- **LinkedIn:** ${linkedinLine}`,
  },
}
