import type { Metadata } from "next";
import { LegalPage } from "@/components/legal-page";

export const metadata: Metadata = { title: "Terms of use" };

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms of use"
      subtitle="The rules for using ToLet Dhaka to find a home or to let one."
      updated="6 December 2026"
      other={{ href: "/privacy", label: "privacy policy" }}
      sections={[
        {
          heading: "What ToLet Dhaka does",
          body: (
            <p>
              ToLet Dhaka lets owners and agents advertise homes and lets tenants find them, message, book visits, prepare rental agreements and keep rent
              records. We are not a party to any tenancy. We do not own or inspect the homes, and we do not hold advances, deposits or rent.
            </p>
          ),
        },
        {
          heading: "Your account",
          body: (
            <ul>
              <li>You sign in with your own mobile number and a one-time code. Keep the code to yourself; you are responsible for what is done with your account.</li>
              <li>Give true information about yourself, your household and your home.</li>
              <li>Anyone letting homes for other people for a charge must apply to be an agent and may do so only while approved.</li>
            </ul>
          ),
        },
        {
          heading: "Listings",
          body: (
            <ul>
              <li>List only a home you own or are authorised to let, with your own photos and the real rent and charges.</li>
              <li>Mark the home as rented once it is taken. A listing expires after 30 days unless you confirm it is still available.</li>
              <li>We check listings automatically and may review, pause, reject or remove any listing that is false, misleading or unlawful.</li>
            </ul>
          ),
        },
        {
          heading: "Agents",
          body: (
            <ul>
              <li>An agent is an independent person or business that we have approved to list homes in named areas. Agents are not our employees, and approval is not a guarantee of their conduct.</li>
              <li>An agent may list a home only with the owner’s permission, confirmed by the owner from their own phone. The owner can end the arrangement; an agreement already signed stays valid.</li>
              <li>While an agent manages a home, tenants contact the agent about it, and the agent handles the messages, visits and the preparation of the agreement. The owner and tenant sign the agreement themselves.</li>
              <li>The agent’s charge is shown on the listing and written into the agreement. It becomes payable only when the agreement is signed by both sides. An agent may not ask for a visit fee, booking money or anything above that charge.</li>
              <li>Charges are paid directly to the agent. ToLet Dhaka records what the agent confirms as received but does not hold or refund the money.</li>
              <li>Anyone on a charge can dispute it. We may uphold, lower, waive or cancel it on ToLet Dhaka; this does not limit anyone’s legal rights.</li>
            </ul>
          ),
        },
        {
          heading: "What is not allowed",
          body: (
            <ul>
              <li>Asking for an advance, booking fee or token money before the home has been seen.</li>
              <li>Fake listings, fake identity documents or pretending to be someone else.</li>
              <li>Harassment, discrimination that the law forbids, spam, or collecting other people’s details for another purpose.</li>
              <li>Trying to break, overload or get around the security of the service.</li>
            </ul>
          ),
        },
        {
          heading: "Agreements, receipts and reviews",
          body: (
            <ul>
              <li>The agreement template and the notes about the law are general help, not legal advice. Registration or stamp paper may still be needed.</li>
              <li>Read an agreement before you sign it. Signing with the code sent to your phone records your acceptance of that exact text, and it cannot be edited afterwards.</li>
              <li>Rent receipts are a record made by the owner. They cannot be edited once issued.</li>
              <li>Reviews must describe your own experience of a tenancy. We may hide a review that breaks these rules.</li>
            </ul>
          ),
        },
        {
          heading: "Staying safe",
          body: (
            <p>
              Visit the home, check the owner’s ownership papers or a utility bill, and sign before paying any advance. A verification mark means that a phone
              number or National ID was checked. It is not a guarantee about a person or a home.
            </p>
          ),
        },
        {
          heading: "ToLet Plus",
          body: <p>ToLet Plus is a paid plan for a fixed period that shows private reviews as described on the plans page. The price and period are shown before you buy.</p>,
        },
        {
          heading: "Suspension",
          body: (
            <p>
              We may suspend an account that breaks these rules. A suspended person is signed out, their listings are paused and their upcoming visits are
              cancelled. We keep a record of moderation decisions.
            </p>
          ),
        },
        {
          heading: "Our responsibility",
          body: (
            <p>
              We work to keep the service accurate and available but cannot promise that it will always be, or that any user or listing is genuine. To the extent
              the law allows, disputes about a home or a tenancy are between the people involved. Nothing here removes a right the law gives you.
            </p>
          ),
        },
        { heading: "Changes", body: <p>When these terms change, we update this page and the date at the top.</p> },
      ]}
    />
  );
}
