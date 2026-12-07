import type { Metadata } from "next";
import { LegalPage } from "@/components/legal-page";

export const metadata: Metadata = { title: "Privacy policy" };

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy policy"
      subtitle="What ToLet Dhaka keeps about you, who can see it and why."
      updated="6 December 2026"
      other={{ href: "/terms", label: "terms of use" }}
      sections={[
        {
          heading: "What we keep",
          body: (
            <ul>
              <li><b>Account:</b> your mobile number, name, whether you rent, let or work as an agent, and your search preferences.</li>
              <li><b>Agents:</b> the application, trade licence details and photos, areas, charges, and the record of owner permissions and charges collected. When an owner confirms an agent, the time, internet address and device used.</li>
              <li><b>Owners added by an agent:</b> the name and mobile number the agent enters, used to send the request for permission.</li>
              <li><b>Activity:</b> listings and photos, saved homes and searches, messages, enquiries, visit bookings, reports, reviews and subscriptions.</li>
              <li><b>Tenancies:</b> agreements, signatures (with the time, internet address and device used to sign), rent payments and receipts.</li>
              <li><b>National ID check, if you ask for one:</b> name on the card, date of birth, NID number and the photos you upload.</li>
              <li><b>Police tenant information form, if you fill it in:</b> addresses, profession, ID number, household members, house help, driver, previous landlord and emergency contact.</li>
            </ul>
          ),
        },
        {
          heading: "Why we use it",
          body: <p>To sign you in, show homes that fit you, connect tenants and owners, produce agreements and receipts, send notifications, and prevent fraud and abuse.</p>,
        },
        {
          heading: "Who can see what",
          body: (
            <ul>
              <li>Listings are public. The map shows an approximate location, and the house number is not shown on the public page.</li>
              <li>Your phone number is shown to people you deal with, and on your listing to signed-in tenants if you allow calls.</li>
              <li>The other person in a chat, booking or agreement sees your name and whether your phone and National ID are verified.</li>
              <li>An approved agent’s public profile shows their business name, areas, office details, usual charge and number of listings.</li>
              <li>Where an agent manages a home, the owner does not see the chats or visit requests, only counts of how interest is going, and the owner’s phone number is not shown to tenants while the arrangement lasts. The agent sees the owner’s name and number.</li>
              <li>Reviews about you are not shown to you. A ToLet Plus member who is deciding whether to rent with you can read them.</li>
              <li>Your NID number is stored encrypted. Your ID photos and agent documents can be opened only by you and our moderators, and each time a moderator reveals the number it is logged.</li>
              <li>The police form is stored encrypted and shown only to you and your landlord, who files it with the police.</li>
              <li>Our moderators see account details, listings, reports, reviews and any chat message flagged as a possible scam or, in chats with an agent, as containing a phone number. The console does not show them your other messages.</li>
            </ul>
          ),
        },
        {
          heading: "Services outside ToLet Dhaka",
          body: (
            <ul>
              <li>One-time codes are sent through an SMS gateway, which receives your number and the message.</li>
              <li>Maps load from OpenStreetMap, whose servers receive your internet address and the area you are viewing. Some sample photos load from Unsplash.</li>
              <li>We do not sell your information.</li>
              <li>We disclose information when the law requires it.</li>
            </ul>
          ),
        },
        {
          heading: "Cookies and location",
          body: (
            <p>
              We set one cookie to keep you signed in for up to 30 days. We use your device’s location only when you choose “near me” or place a pin for a
              listing, and your browser asks you first.
            </p>
          ),
        },
        {
          heading: "How long we keep it",
          body: (
            <p>
              Records of one-time codes are deleted after about an hour. Other information is kept while your account exists. Signed agreements, receipts and
              moderation records are kept because the other party or the law may need them.
            </p>
          ),
        },
        {
          heading: "Your choices",
          body: <p>You can change your name and preferences in your account, and edit or delete your listings. You can ask us to correct or delete other information about you.</p>,
        },
        { heading: "Changes", body: <p>When this policy changes, we update this page and the date at the top.</p> },
      ]}
    />
  );
}
