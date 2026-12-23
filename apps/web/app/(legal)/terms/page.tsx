import type { Metadata } from "next";
import Link from "next/link";
import { contactEmail, legalUpdated, operator } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Terms of service",
  description: "The rules for using Beacon, and what you can expect from us.",
};

export default function TermsPage() {
  return (
    <>
      <h1>Terms of service</h1>
      <p>Last updated {legalUpdated}</p>
      <p>
        These terms are an agreement between you and {operator}, which runs
        Beacon from India. By using Beacon, with or without an account, you
        agree to them. If you use it for a company, you confirm you can agree on
        its behalf.
      </p>

      <h2>What Beacon does</h2>
      <p>
        Beacon opens a web page, checks it against automated accessibility rules
        and shows the issues it finds, with suggested fixes. Some of the ranking
        and suggestions come from AI and can be wrong. Check a fix before you
        ship it.
      </p>
      <p>
        <strong>A clean report doesn’t prove a page is accessible</strong> or
        that it meets any law or standard. Automated checks miss many barriers.
        Beacon’s reports aren’t legal advice or a certificate.
      </p>

      <h2>Your account</h2>
      <p>
        You must be 18 or over. Give us accurate details, keep your password to
        yourself and tell us if you think someone else has used your account.
        You’re responsible for what happens under it.
      </p>

      <h2>Pages you scan</h2>
      <p>
        Scan only pages you own or have permission to test. Beacon loads each
        page from our servers, runs its scripts and takes screenshots. Repeat
        scans do this again on the schedule you choose.
      </p>
      <p>Don’t use Beacon to:</p>
      <ul>
        <li>overload a site or get around its access controls</li>
        <li>reach private networks or systems</li>
        <li>collect people’s personal data</li>
        <li>get around our scan limits, or resell scans without our agreement</li>
        <li>break the law or someone else’s rights</li>
      </ul>

      <h2>Your content</h2>
      <p>
        Your pages and reports stay yours. You let us load, copy, store and
        process them, using the companies named in our{" "}
        <Link href="/privacy">privacy policy</Link>, so we can run Beacon for
        you. That permission ends when they’re deleted, except for short-lived
        copies described in that policy.
      </p>

      <h2>Free scans and limits</h2>
      <p>
        You can scan one page without an account. We delete that report after 24
        hours unless you save it. We limit how many scans run, and we may change
        those limits. We won’t charge you unless you’ve agreed to a price first.
      </p>

      <h2>Stopping</h2>
      <p>
        You can stop using Beacon at any time. Delete your projects in Beacon,
        and email{" "}
        <a href={"mailto:" + contactEmail}>{contactEmail}</a> to delete your
        account. We may pause or close an account that breaks these terms or puts
        Beacon or other people at risk. We may also change or shut down Beacon.
        If we shut it down, we’ll try to give you time to save your reports.
      </p>

      <h2>What we don’t promise</h2>
      <p>
        We provide Beacon as it is. We don’t promise that it will always be
        available, find every issue or be free of mistakes.
      </p>
      <p>
        As far as the law allows, we aren’t liable for indirect losses, or for
        lost profit, data or business. Our total liability for any claim is
        limited to what you paid us for Beacon in the 12 months before it.
        Nothing here limits rights or liability that the law says can’t be
        limited.
      </p>

      <h2>Law and changes</h2>
      <p>
        Indian law applies to these terms, and the courts in Delhi handle
        disputes. If the law where you live gives you rights that can’t be
        waived, you keep them.
      </p>
      <p>
        We may update these terms. We’ll change the date above, and tell account
        holders before any major change takes effect. If you keep using Beacon
        after that, the new terms apply.
      </p>
    </>
  );
}
