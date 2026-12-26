import type { Metadata } from "next";
import Link from "next/link";
import { contactEmail, legalUpdated, operator } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Privacy policy",
  description:
    "What Beacon stores, who handles it, how long it’s kept and how to get it deleted.",
};

const email = <a href={"mailto:" + contactEmail}>{contactEmail}</a>;

export default function PrivacyPage() {
  return (
    <>
      <h1>Privacy policy</h1>
      <p>Last updated {legalUpdated}</p>
      <p>
        Beacon is run by {operator} in India. This page covers what we store
        when you use Beacon, and what you can ask us to do with it. Questions go
        to {email}.
      </p>

      <h2>What we store</h2>
      <ul>
        <li>
          <strong>Your account.</strong> Your name, email address and a scrambled
          (hashed) version of your password. We can’t read the password itself.
        </li>
        <li>
          <strong>Your sign-ins.</strong> The IP address and browser details of
          each session, so we can keep your account secure.
        </li>
        <li>
          <strong>Your pages and reports.</strong> The addresses you add, your
          scan settings, the accessibility issues we find, short pieces of the
          page’s HTML, and screenshots of the page.
        </li>
        <li>
          <strong>Free scans.</strong> If you scan without an account, we store
          the report, the site’s address and a one-way code made from your IP
          address. We use the code to limit free scans. We don’t store the IP
          address with it.
        </li>
        <li>
          <strong>Visits.</strong> Which of our pages get opened, the site a
          visitor came from, their language, rough location and type of device.
          We work out the location from the IP address and don’t store the
          address. Ids in our own addresses are left out, so a visit doesn’t say
          which report was opened.
        </li>
        <li>
          <strong>Crashes.</strong> When Beacon breaks, what went wrong and
          where in our code. We remove web addresses, email addresses and ids
          first.
        </li>
      </ul>
      <p>
        Beacon opens pages in its own browser, without your cookies or logins,
        so it sees what any visitor would. If a page shows personal details in
        public, they can appear in its screenshots and report.
      </p>
      <p>
        You can give Beacon a test account so it can scan pages behind a
        sign-in. We encrypt those details, and the tokens of any tool you
        connect, before we save them. Use an account made for testing, because
        whatever that account sees can appear in screenshots.
      </p>

      <h2>Who in your team sees it</h2>
      <p>
        Everyone you invite to a workspace can see its reports, limited to the
        websites you choose. We keep a record of who changed what. A report you
        share by link opens for anyone with that link, until it ends or you
        stop sharing it. If you connect Slack, GitHub, GitLab, Jira, Linear or a
        webhook, we send it the issues and results you asked for.
      </p>

      <h2>Signing in with Google or GitHub</h2>
      <p>
        If you choose one of these, we receive your name, email address and
        profile picture. We also store the sign-in tokens they send us. We use
        all of this only to create your account and sign you in. We can’t see
        your Google password, email, files or contacts, and we don’t ask for
        access to your code on GitHub.
      </p>
      <p>
        We don’t sell Google user data, use it for ads, send it to an AI model
        or share it with anyone except the companies below that host Beacon.
        Beacon’s use of information received from Google APIs follows the{" "}
        <a href="https://developers.google.com/terms/api-services-user-data-policy">
          Google API Services User Data Policy
        </a>
        , including the Limited Use requirements.
      </p>
      <p>
        You can remove Beacon’s access at any time in your{" "}
        <a href="https://myaccount.google.com/connections">Google</a> or{" "}
        <a href="https://github.com/settings/applications">GitHub</a> settings.
      </p>

      <h2>How we use AI</h2>
      <p>
        AI ranks the issues in a report and suggests fixes. For each scan, the
        model gets the page’s address and title, the issues found and short
        pieces of the HTML involved. It doesn’t get screenshots, your name or
        your email address.
      </p>
      <p>
        The company that runs the model for us is listed below. Under{" "}
        <a href="https://ai.google.dev/gemini-api/terms">its terms</a>, it
        doesn’t use this content to improve its products, and keeps it for a
        limited time only to check for misuse.
      </p>

      <h2>Who handles your data</h2>
      <p>These companies run parts of Beacon for us:</p>
      <ul>
        <li>
          <strong>netcup</strong> runs our server in Germany. It holds the
          website, the database of accounts and reports, the scans and our
          logs.
        </li>
        <li>
          <strong>Google</strong> runs our current AI model, and provides
          sign-in if you use it.
        </li>
        <li>
          <strong>ElevenLabs</strong> reads the text of public pages aloud when
          someone plays a report with the human voice. It never gets text from
          pages behind a sign-in. We delete the audio after 30 days without a
          play.
        </li>
        <li>
          <strong>GitHub</strong> provides sign-in if you use it.
        </li>
        <li>
          <strong>Resend</strong> sends invitations, alerts and reports by
          email.
        </li>
        <li>
          <strong>Paddle</strong> sells the paid plans and handles payment, tax
          and invoices. It receives your email address. We never see your card
          number.
        </li>
        <li>
          <strong>Cloudflare</strong> stores screenshots and encrypted backups.
          It also checks that you’re a person, if you see that check before a
          free scan. For that it receives your IP address and browser details.
        </li>
      </ul>
      <p>
        They may process data outside your country, including in the United
        States. We don’t sell your data or show ads. We’d share it with
        authorities only if the law requires us to.
      </p>

      <h2>Cookies</h2>
      <p>
        We use cookies to keep you signed in and to remember that you’ve used
        your free scan. Your browser also remembers your light or dark theme and
        whether you turned animations off. We count visits without cookies, and
        don’t use advertising ones.
      </p>

      <h2>How long we keep it</h2>
      <ul>
        <li>
          <strong>Free scans</strong> are deleted after 24 hours, along with
          their screenshots, unless you save the report to an account.
        </li>
        <li>
          <strong>Pages and websites</strong> stay until you delete them. That
          also deletes their reports and screenshots.
        </li>
        <li>
          <strong>Your account</strong> stays until you ask us to delete it.
        </li>
        <li>
          <strong>Working copies</strong> last a little longer. Our scan queue
          keeps the addresses, page titles and issue types of recent scans until
          newer ones replace them. AI suggestions are kept there for up to 24 hours, and
          deleted data can stay in database backups for a limited time.
        </li>
      </ul>

      <h2>Your choices</h2>
      <p>
        Email {email} to get a copy of your data, correct it or delete your
        account. Write from the address on your account so we know it’s you.
        We’ll reply within 30 days. Use the same address for a complaint. You
        can also complain to the data protection authority where you live.
      </p>
      <p>
        Beacon is for people aged 18 and over. If you think someone younger has
        an account, tell us and we’ll delete it.
      </p>

      <h2>Changes to this policy</h2>
      <p>
        We’ll update this page and its date when something changes. If the
        change affects how we use data we already have, we’ll tell account
        holders before it takes effect.
      </p>
      <p>
        Our <Link href="/terms">terms of service</Link> cover the rest of how
        Beacon works.
      </p>
    </>
  );
}
