import type { Metadata } from "next";
import Link from "next/link";
import Navbar from "@/components/layout/Navbar";
import Footer from "@/components/layout/Footer";
import { signInSummary, type SignInSummary } from "@/core/auth/sign-in-methods";

// The shopkeeper steps name the sign-in methods that are switched on right now
// (the same check as /login), so read them per request, not at build time.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "How to Use Xplosale — Buyer, Shopkeeper, Job Seeker & Employer Guide",
  description:
    "Step-by-step guide to Xplosale: find local shops and message them, list a shop for free, find and apply for jobs, and post jobs with a built-in hiring pipeline. You pay sellers directly; Xplosale takes no payment.",
  alternates: { canonical: "/guide" },
  openGraph: {
    title: "How to Use Xplosale — Buyer, Shopkeeper, Job Seeker & Employer Guide",
    description: "Step-by-step guide for buyers, shopkeepers, job seekers, and employers on Xplosale.",
    type: "website",
  },
};

interface Step {
  title: string;
  body: string;
}

const BUYER_STEPS: Step[] = [
  { title: "Browse shops near you", body: "Go to the Shops directory and filter by your city, area, or category — clothing, groceries, electronics, and more." },
  { title: "Open a shop page", body: "Check the ✓ Verified badge, customer reviews, working hours, and photos to know who you're buying from." },
  { title: "Pick a product", body: "Tap any product to see its photos, price, and stock. Press Message shop to ask about it, or call the shop." },
  { title: "Agree the deal in chat", body: "Agree the price, pickup or delivery, and how you pay with the shop. You pay the shop directly — Xplosale takes no payment and holds no money. Inspect the item first and never pay in advance." },
  { title: "Leave a review", body: "Once the shop has replied to you, you can rate it. Reviews tied to real conversations help the whole community shop with confidence." },
];

const ACCOUNT_STEP: Record<SignInSummary, Step> = {
  both: { title: "Create your free account", body: "Sign in with Google or an email link. Listing a shop is free — no card needed." },
  google: { title: "Create your free account", body: "Sign in with your Google account. Listing a shop is free — no card needed." },
  email: { title: "Create your free account", body: "Sign in with a link we email you. Listing a shop is free — no card needed." },
  // Matches the login page while no sign-in method is set up.
  none: { title: "Browse now, sign in later", body: "You can look around without an account. Sign-in isn't switched on yet; once it is, you sign in and list your shop free — no card needed." },
};

const SHOPKEEPER_STEPS_AFTER_ACCOUNT: Step[] = [
  { title: "Open your shop in 4 steps", body: "Go to Shops → Open a Shop. The wizard walks you through basics, location, and details. It takes about 3 minutes, and your progress saves automatically." },
  { title: "Upload your storefront photo", body: "A clear photo of your shop board builds instant trust — it's required before your shop can go live." },
  { title: "Add your products", body: "Add names, prices, photos, and stock for your best-selling items. You can start with 2 products free." },
  { title: "Show how customers can pay you", body: "Add the payment details you accept and whether you deliver. Customers pay you directly; Xplosale never takes payment." },
  { title: "Submit for review", body: "Hit Submit and our team activates most shops within 24 hours. You'll see the live link right away." },
  { title: "Print your QR poster & share", body: "Print the free QR poster for your counter and share your shop link in WhatsApp groups — that's how your regulars start finding you online." },
  { title: "Answer messages daily", body: "Customers message you from your shop page. Reply in Messages to agree price, pickup or delivery." },
  { title: "More products later", body: "Paid shop plans aren't on sale yet. When they are, they'll add room for 30–50 products, an analytics dashboard and featured placement. Until then you can't be charged for anything." },
];

const JOB_SEEKER_STEPS: Step[] = [
  { title: "Set up your job seeker profile", body: "Go to Account → Job seeker settings, add your details, and upload your resume. A complete profile lets employers and our matching engine find you." },
  { title: "Search and filter jobs", body: "Browse /jobs and narrow down by city, work type, employment type, experience level, salary, and verified employers to find roles that fit." },
  { title: "Save jobs for later", body: "Tap the heart on any job to save it. Your saved roles wait for you under Account → Saved jobs." },
  { title: "Apply with confidence", body: "Open a role, review the company, and tap Apply Now. Add an optional cover letter — a chat thread opens with the employer the moment you apply." },
  { title: "Verify to apply without limits", body: "Unverified accounts can apply to 10 jobs a day. Verify your identity to remove the limit and show employers a trust badge." },
  { title: "Track your applications", body: "Follow each application's status — Applied → Reviewed → Shortlisted → Hired — under Account → Applications, and reply to employers in chat." },
  { title: "Watch for recommendations & invites", body: "Keep your profile visible to get matched roles under Recommendations, and respond to direct recruiter invitations in your Invites inbox." },
];

const EMPLOYER_STEPS: Step[] = [
  { title: "Post a job in 4 steps", body: "Go to Account → My Job Postings → Post a Job. The wizard covers role basics, location, skills & compensation, and review. Drafts autosave as you go." },
  { title: "Publish within your plan", body: "The free plan allows up to 3 active postings. A paid plan with a higher limit and analytics isn't on sale yet; if you need more postings, ask us and an admin can add post credits." },
  { title: "Set up your hiring pipeline", body: "Customise your stages under Pipeline Settings, then manage every applicant on a drag-and-drop Kanban board with notes, ratings, and tags." },
  { title: "Test candidates' skills", body: "Build reusable test templates and assign them from the pipeline. Candidates take the test in-browser and scores show on their application." },
  { title: "Email candidates with templates", body: "Reach candidates directly from the board using reusable email templates — keep your whole hiring team in sync." },
  { title: "Invite great candidates", body: "Invite matching candidates to apply to your roles; they accept or decline from their Invites inbox." },
  { title: "Track performance with analytics", body: "Posting analytics (daily views, apply clicks, shares and an applicant funnel) come with the paid plan, which isn't on sale yet." },
];

function StepList({ steps, accent }: { steps: Step[]; accent: string }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {steps.map((step, i) => (
        <div
          key={step.title}
          style={{
            display: "flex", gap: 14, alignItems: "flex-start",
            background: "var(--white)", border: "1px solid var(--line)",
            borderRadius: 14, padding: "16px 18px",
          }}
        >
          <span style={{
            width: 30, height: 30, borderRadius: "50%", flexShrink: 0,
            background: accent, color: "#fff",
            display: "inline-flex", alignItems: "center", justifyContent: "center",
            fontSize: 14, fontWeight: 800,
          }}>
            {i + 1}
          </span>
          <div>
            <p style={{ fontSize: 15, fontWeight: 700, color: "var(--ink)", margin: "2px 0 4px" }}>
              {step.title}
            </p>
            <p style={{ fontSize: 14, color: "var(--ink-soft)", margin: 0, lineHeight: 1.6 }}>
              {step.body}
            </p>
          </div>
        </div>
      ))}
    </div>
  );
}

export default function GuidePage() {
  return (
    <>
      <Navbar />
      <main style={{ minHeight: "100vh", padding: "calc(62px + clamp(28px,5vw,56px)) clamp(16px,4vw,32px) clamp(40px,6vw,72px)", fontFamily: "var(--body)" }}>
        <div style={{ maxWidth: 760, margin: "0 auto" }}>

          <p className="eyebrow" style={{ color: "var(--clay-text)", margin: "0 0 10px" }}>Getting Started</p>
          <h1 style={{ fontFamily: "var(--display)", fontWeight: 800, fontSize: "clamp(28px,5vw,44px)", color: "var(--ink)", margin: "0 0 10px", lineHeight: 1.1 }}>
            How to use Xplosale
          </h1>
          <p style={{ fontSize: 15, color: "var(--ink-faint)", margin: "0 0 40px", lineHeight: 1.6 }}>
            Whether you&rsquo;re buying from local shops or putting your own shop online,
            here&rsquo;s everything step by step. Questions? Check the{" "}
            <Link href="/faq" style={{ color: "var(--clay-text)", fontWeight: 600 }}>FAQ</Link>.
          </p>

          {/* Buyer guide */}
          <section style={{ marginBottom: 44 }}>
            <h2 style={{ fontFamily: "var(--display)", fontWeight: 700, fontSize: 24, color: "var(--ink)", margin: "0 0 6px" }}>
              🛍 For buyers
            </h2>
            <p style={{ fontSize: 14, color: "var(--ink-faint)", margin: "0 0 16px" }}>
              Find real shops in your neighbourhood and message them.
            </p>
            <StepList steps={BUYER_STEPS} accent="var(--blue)" />
            <Link
              href="/shops"
              style={{
                display: "inline-block", marginTop: 16, padding: "11px 24px",
                background: "var(--blue)", color: "#fff", borderRadius: 11,
                fontSize: 14, fontWeight: 700, textDecoration: "none",
              }}
            >
              Browse shops →
            </Link>
          </section>

          {/* Shopkeeper guide */}
          <section style={{ marginBottom: 44 }}>
            <h2 style={{ fontFamily: "var(--display)", fontWeight: 700, fontSize: 24, color: "var(--ink)", margin: "0 0 6px" }}>
              🏪 For shopkeepers
            </h2>
            <p style={{ fontSize: 14, color: "var(--ink-faint)", margin: "0 0 16px" }}>
              Put your shop online for free and let customers message you.
            </p>
            <StepList steps={[ACCOUNT_STEP[signInSummary()], ...SHOPKEEPER_STEPS_AFTER_ACCOUNT]} accent="var(--clay)" />
            <Link
              href="/shops/manage/new"
              style={{
                display: "inline-block", marginTop: 16, padding: "11px 24px",
                background: "var(--clay)", color: "var(--on-accent)", borderRadius: 11,
                fontSize: 14, fontWeight: 700, textDecoration: "none",
              }}
            >
              Open your shop free →
            </Link>
          </section>

          {/* Job seeker guide */}
          <section style={{ marginBottom: 44 }}>
            <h2 style={{ fontFamily: "var(--display)", fontWeight: 700, fontSize: 24, color: "var(--ink)", margin: "0 0 6px" }}>
              🧑‍💼 For job seekers
            </h2>
            <p style={{ fontSize: 14, color: "var(--ink-faint)", margin: "0 0 16px" }}>
              Find jobs, check the company and apply. Employers can verify their company, and verified ones carry a badge.
            </p>
            <StepList steps={JOB_SEEKER_STEPS} accent="var(--green)" />
            <Link
              href="/jobs"
              style={{
                display: "inline-block", marginTop: 16, padding: "11px 24px",
                background: "var(--green)", color: "#fff", borderRadius: 11,
                fontSize: 14, fontWeight: 700, textDecoration: "none",
              }}
            >
              Browse jobs →
            </Link>
          </section>

          {/* Employer guide */}
          <section style={{ marginBottom: 44 }}>
            <h2 style={{ fontFamily: "var(--display)", fontWeight: 700, fontSize: 24, color: "var(--ink)", margin: "0 0 6px" }}>
              🏢 For employers
            </h2>
            <p style={{ fontSize: 14, color: "var(--ink-faint)", margin: "0 0 16px" }}>
              Post roles, manage applicants end-to-end, and hire faster with a built-in ATS.
            </p>
            <StepList steps={EMPLOYER_STEPS} accent="var(--purple)" />
            <Link
              href="/me/employer/jobs/new"
              style={{
                display: "inline-block", marginTop: 16, padding: "11px 24px",
                background: "var(--purple)", color: "#fff", borderRadius: 11,
                fontSize: 14, fontWeight: 700, textDecoration: "none",
              }}
            >
              Post a job →
            </Link>
          </section>

          {/* Cross links */}
          <div style={{
            background: "var(--paper-2)", border: "1px solid var(--line)", borderRadius: 16,
            padding: "20px 24px", display: "flex", gap: "10px 28px", flexWrap: "wrap", justifyContent: "center",
          }}>
            <Link href="/m" style={{ fontSize: 14, fontWeight: 600, color: "var(--ink-soft)", textDecoration: "none" }}>🛒 Marketplace</Link>
            <Link href="/jobs" style={{ fontSize: 14, fontWeight: 600, color: "var(--ink-soft)", textDecoration: "none" }}>💼 Jobs</Link>
            <Link href="/faq" style={{ fontSize: 14, fontWeight: 600, color: "var(--ink-soft)", textDecoration: "none" }}>❓ FAQ</Link>
            <Link href="/terms" style={{ fontSize: 14, fontWeight: 600, color: "var(--ink-soft)", textDecoration: "none" }}>📄 Terms</Link>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
