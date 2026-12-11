# Photographers4U: Feature Inventory

A complete list of what the product does today, grouped by who uses it.

- **End users (clients):** people looking for and contacting a photographer.
- **Photographers:** a public P4U profile, plus **P4U Studio**, the workspace for running a photography business.
- **Studio clients:** a photographer's own customers, reached through public links (enquiry page, quotation, client portal, deliverables page). They don't need an account.
- **Admin and staff:** the internal team (`admin` and `sales` roles).

---

## 1. Platform-wide

### Accounts and sign-in
- **WhatsApp OTP sign-in (primary):** enter a phone number and receive a 6-digit code on WhatsApp. Unknown numbers get an account automatically. Codes expire and allow 5 attempts.
- **Email OTP sign-in (fallback):** "Use email instead" sends a 6-digit code by email (codes are stored hashed). Unknown emails get an account that is already verified.
- **Email and password:** registration, login, required email verification, and automatic sign-in after verifying.
- **Magic-link sign-in** by email.
- **Forgot and reset password**, with a confirmation email when the reset succeeds.
- **Set a password** on accounts created by OTP.
- **Change email**, confirmed through a link sent to the current address.
- **Resend the verification email.**
- **Email-verification error pages** for invalid links, expired links, a missing account and the wrong account.
- **Automatic display name** derived from the email address (for example "asha.k" becomes "Asha K").
- **Account page** (profile details, email verification) and **Security page** (password).
- **Sign-in dialog** that opens wherever an action needs an account, such as Call or Email on a profile.
- **Account deletion** removes the user's photographer profile, sessions, accounts, bookmarks and notifications.

### Notifications
- **In-app notification bell** with unread items, mark one as read, and mark all as read.
- **Notification types:** profile approved, rejected or on hold; someone bookmarked you; enquiry received; team invite; team invite accepted or declined; team member left.

### Transactional emails (React Email via Resend)
- Auth: verify email, email verified, magic link, sign-in OTP, password reset, password reset success, email change.
- Review: submission approved, submission on hold, submission rejected (with the reason).

### Site-wide UX
- Responsive navbar, a mobile bottom navigation bar, a footer and a floating WhatsApp button.
- Light and dark themes, a top loading bar and toast notifications.
- Cookie banner with consent, and a "forget my analytics data" endpoint.
- PostHog product analytics, plus first-party analytics (see [Admin › Website traffic](#website-traffic-analytics)).
- SEO: structured data (ProfessionalService, BreadcrumbList, FAQPage) and per-profile Open Graph images.
- Voice dictation on some text fields, using the Web Speech API.

### Company and legal pages
- Home, About us, Contact, Join us, Become a photographer, P4U Studio landing page.
- Privacy policy, Cookie policy, Terms.

---

## 2. End user (client) side

### Discovering photographers
- **Photographer directory** on the home page, with a hero and search.
- **Search** by photographer or studio name. It tolerates typos, and suggestions appear as you type (`/photographers/suggest`).
- **Filters:** city, years of experience (1–10+), and speciality (multi-select).
- **"Use my location"** finds the nearest city.
- **Sort:** newest, oldest, name A–Z, name Z–A.
- **Active filter chips**, a filter dialog (a full-screen sheet on mobile), and pagination.
- **Empty states** for "no photographers match" and "none live yet".
- **Featured photographers** carousel and a page at `/photographers/featured`.
- **City landing pages** at `/photographers/[city]`, plus a city directory. More than 50 Indian cities are covered.
- **Verified badge** on approved profiles.

### Photographer profile (`/p/[slug]`)
- Hero avatar, name, city, experience and bio.
- **Portfolio gallery** in a masonry layout with a full-screen lightbox. Pinned photos show first.
- **Featured videos:** an embedded YouTube video and Instagram Reel.
- **Specialities with starting prices**, or "Custom pricing".
- **Call and Email buttons.** Contact details are revealed only to signed-in users, and every tap is logged as a contact event.
- **Send enquiry** button, which goes straight into the photographer's Studio enquiry pipeline. It is hidden when the studio has paused enquiries.
- **Bookmark (wishlist)** the photographer.
- **Share profile** and copy link.
- A profile view is recorded on every visit and feeds the photographer's insights.

### User dashboard
- **Saved & contacted** (`/dashboard/bookmarks`) lists the photographers you wishlisted and the ones you reached out to.
- **Team invites** (`/invites`): accept or decline an invitation to join a studio's team.

---

## 3. Studio clients (public, token- and slug-based pages)

### Enquiry landing page (`/book/[slug]`)
- The studio's own branded enquiry page: cover photo, headline, subtext, button label and thank-you message.
- **Configurable fields:** email, shoot type, event date, venue, guests, budget and message.
- Contact links at the bottom: Instagram, WhatsApp and phone.
- **Tracked links:** `?c=` campaign tags and source attribution (Instagram, Facebook, WhatsApp, Google, referral, website, walk-in and more).
- Visits are counted per day, per source and per campaign, so conversion can be measured.

### Quotation page (`/q/[token]`)
- View an itemised quote: line items, discount, tax, validity, payment policy and terms.
- **Respond:** accept, request changes (with a message), or decline.

### Client portal (`/portal/[token]`)
- Project overview with events, dates and venues.
- **Optional 4-digit PIN.** Too many failed attempts lock the portal for a while.
- **Quote:** view the quote document (an upload or a link), when the studio makes it visible.
- **Payments:** total, paid, balance, and the instalment plan with upcoming, overdue, part-paid and paid states. Can be hidden by the studio.
- **Contract:** read the standard contract plus additional terms, and **e-sign** it (typed full name and drawn signature). The studio can require a signature before the team, deliverables and WhatsApp group unlock.
- **Team:** the client-facing list of who is working the shoot.
- **Deliverables:** what was promised.
- **WhatsApp group** invite link.
- **Raise requests** about photos, video, the album or anything else, and track whether each one is open or done.

### Deliverables page (`/d/[slug]`)
- A themed page per project where the client finds every film, gallery and file, organised event by event.
- Three themes (Classic, Noir, Heirloom), three font styles (Sans, Serif, Modern) and an accent colour.
- **Optional password protection** with a hint. The password is stored hashed.

---

## 4. Photographer side

### 4a. P4U public profile and onboarding
- **5-step onboarding wizard:** avatar → profile (name, bio, city, experience, Instagram Reel, YouTube video) → services (specialities with starting prices) → contact details → review photos (a minimum number of portfolio photos).
- **Submit for review**, followed by an "Your application is under review" state.
- **Workflow states:** draft, submitted, approved, rejected, on hold, and pending verification (for profiles that admins created or imported).
- **Editing is locked** while a profile is submitted, rejected or on hold. This is enforced on the server, which returns 403.
- **After approval, manage the profile:** profile details, contact details (email is normalised and unique regardless of case), and offerings (specialities and starting prices).
- **Portfolio manager:** upload, reorder by drag, **pin up to 5 photos** so they show first, and delete. Uploads are queued and images are processed with sharp before going to ImageKit.
- **Profile insights:** profile views, contact clicks (calls and emails), who saved you, portfolio image count and recent activity, filtered by date range.
- **Change history:** profile, contact and offering edits.
- **Delete** the photographer profile.
- Receives notifications and emails for approval, rejection or hold, bookmarks and enquiries.

### 4b. P4U Studio (business workspace, `/studio`)

**Setup**
- Studio onboarding: "I shoot solo" or "I run a studio", plus business name, WhatsApp number and city.
- **How it works:** short video walkthroughs for every part of Studio.
- **List on Photographers4U:** a guided setup to create, complete and submit the public P4U profile from inside Studio.

**Dashboard**
- Key numbers: enquiries, booked value, payments received, and shoots in the next 30 days.
- Enquiry pipeline chart and a date-range filter.
- **Needs your action:** client requests, new leads, overdue edits and crew gaps.

**Enquiries (CRM)**
- An enquiry table with sources (P4U, Instagram, Facebook, WhatsApp, Google, referral, website, walk-in, other) and channels (manual, P4U profile, landing page, P4U call).
- **Statuses:** new → proposal sent → following up → booked or lost.
- Add enquiries by hand, edit them, assign them to a team member, take notes, and delete them.
- Capture shoot type (wedding, pre-wedding, engagement, birthday, maternity, baby, corporate, portrait, product, fashion, other), event date, venue, budget and guest count.
- **Quick quote** from an enquiry. You can start from saved templates, and revisions are numbered.
- **Mark as booked** to convert an enquiry into a project, or **mark lead as lost**.
- **Pause or resume** new enquiries from the P4U profile and the landing page.
- **Landing page editor:** headline, cover, fields, button, thank-you message, contact links and slug, with desktop and mobile previews and a "make page live" switch.
- **Lead analytics:** landing-page visits, page conversion, bookings from leads, breakdowns by channel and campaign, daily activity, and tracked links with ad tags.

**Follow-ups**
- Schedule a follow-up on any enquiry by call, WhatsApp, meeting or email, with a date, an optional time and a note.
- Mark a follow-up as taken (with the outcome) or not taken, and schedule the next one in the same step.
- An overdue indicator, and **Calendar, Stages (board) and List** views with month navigation.

**Quotations**
- A quotation builder: line items, quantity and unit price, discount, tax %, valid-until date, payment policy and terms.
- Numbering per studio (Q-0001 and up).
- **Statuses:** draft, sent, accepted, changes requested, declined.
- Share the client link (`/q/[token]`) and send a revised quote.
- **Rates & defaults:** a rate card, default validity, tax, payment policy and terms, and saved quote templates.

**Projects**
- Project list (All, Active, Completed, Archived) and create, edit and delete.
- Each project has these tabs:
  - **Overview:** client details, package value, received, balance due, next event, notes and the client WhatsApp group link.
  - **Events & crew:** multiple events per project (haldi, wedding, reception and so on), each with date, start and end time, venue, Google Maps link, on-ground contact, guest count, crew sizes per slot (candid, traditional, cinematographer, videographer, drone, assistant, lightman), extra services (photo booth, 360 booth, live streaming, LED wall, same-day edit, instant prints, reels, album) and notes. Events can be duplicated or deleted, and crew is assigned from a crew picker.
  - **Schedule:** the plan for each event day.
  - **Quote:** upload a quote file or paste a link, and show or hide it on the portal.
  - **Payments:** tax %, instalment plan (resettable to the studio default), payments recorded, part-paid and fully-paid states, and portal visibility.
  - **Contract:** standard contract with extra terms, require a signature, show or hide it, and view the client's signature with its timestamp.
  - **Deliverables:** promised items (candid photos, traditional photos, cinematic film, traditional video, highlight reel, teaser, reels, album, drone footage, raw footage, prints), each with a quantity or unlimited, edited or unedited. Studio packages can be applied in one step.
  - **Team:** the client-facing team list.
- **Client portal sharing:** generate a link, set or remove a PIN, and copy the link.
- Folders for organising a project's files.

**Crew scheduling**
- Every event across every project, with **Month, Week, Day, List and By-crew** views.
- Spot crew gaps (crew needed versus assigned).
- **CSV export** of the crew schedule for a date range.

**Team**
- A roster of in-house staff and freelancers, each with a role (photographer, cinematographer, editor, assistant, drone operator, album designer, other), phone, email and day rate.
- **Add from P4U:** search Photographers4U photographers and invite them. They accept or decline, and can leave later.
- Edit and remove members, and resend invites.

**Post production**
- Every deliverable and editing job across projects.
- Tasks have a type (photos, video, album, reel, teaser, other), status (not started → in progress → review → done), priority, assignee, due date and notes.
- Filters include "Unassigned".

**Client requests**
- Requests from the client portal, or logged by the studio, with category, assignee, remark, and an open or done status.

**Deliverables pages**
- One themed page per project with a block editor (heading, link, text and divider blocks) that supports reorder, hide, show and delete.
- Theme, font and accent colour, cover image, and desktop and mobile previews.
- **Status:** draft → live → archived, and archived pages can be restored.
- Set or remove a password with a hint, and copy the public link.

**Data backup**
- For every past event with crew assigned, track each crew member's memory cards: pending, copied, or backed up twice.
- Record primary and backup storage locations and notes, so that no card is formatted too early.

**Finances**
- Record **client payments, crew payouts and expenses**.
- Payment modes: UPI, bank transfer, cash, card, cheque, online, other.
- Expense categories: equipment, travel, food, accommodation, rent, software, marketing, salaries, printing, other.
- Totals for received, balance due, crew payouts, expenses and **net profit**.
- Receipt and invoice numbering.

**Settings**
- **Services:** the studio's own services under platform categories, plus deliverables, crew roles and other services.
- **Packages:** reusable deliverable packages.
- **Payment & invoice:** a default instalment split (percentages that must total 100%; due before or after the event, or on custom days), enabled payment modes, invoice prefix, next number, terms, due period, GST number (GSTIN), bank details, and amount in words.
- Contract template, studio details and account.

---

## 5. Admin and staff side (`/admin`)

### Roles and access
- **admin:** full access, including adding staff and **logging in as a photographer** (impersonation, time-limited, with a banner). Admins cannot impersonate other admins.
- **sales:** can review and edit photographers, but cannot add staff or impersonate.
- **Command bar:** search photographers, users and pages, and jump anywhere.

### Dashboard
- Headline numbers and trends for photographers, engagement and website traffic, with range tabs.
- Counters for submitted, pending verification and on hold.

### Photographers
- **Overview:** pipeline bars, waiting-for-review count, live profiles, profile completeness, where sign-ups stop (drafts by onboarding step), and supply versus demand by city.
- **Action items** ranked Urgent, Important or When you can. They flag missing photos, thin portfolios, no specialities, short bios, no city, live profiles with no views, unanswered enquiries, and abandoned drafts.
- **List** with search, status filter, city, onboarding step, created-date range, a "stale" filter (more than 7 days) and issue filters.
- **Sort:** review queue, updated, created, or name.
- Pagination and 30-day profile-view counts.
- **Bulk actions:** select a page, then approve, feature or unfeature.
- **Create a photographer** manually (name, email, phone). The profile starts as pending verification.

### Photographer detail (`/admin/photographer/[id]`)
- The full submission: profile, contact and visibility settings, specialities and prices, and portfolio.
- **Edit mode:** change the profile, avatar, contact details and specialities. The portfolio supports upload, pin, reorder and delete.
- **Review actions:** approve, reject, or put on hold with a reason. Only valid transitions are allowed, and an email plus an in-app notification are sent after the change commits.
- **Feature** or unfeature the profile.
- **Health panel:** profile views, unique visitors, call and email taps, booking page, booked, and missing items.
- **Staff notes** (internal) and a **staff activity feed**.
- Copy a preview link, and log in as the photographer.

### Review queue (`/admin/review`)
- A focused workspace to go through profiles awaiting a decision, with a checklist (profile photo, specialities with prices, city, experience, phone, showreel).
- **Keyboard shortcuts:** `j`/`k` to move between profiles, `a` approve, `h` hold, `r` reject, `o` open the full profile, `?` show the shortcut list, and ⌘/Ctrl+Enter to send a reason.

### Engagement
- Profile views, contact clicks (calls and emails), view-to-contact rate, and profiles saved, with trends.

### Users
- Every account on the platform, filterable by role (clients, photographers, admins, sales), with what each person has done.

### Staff and performance
- **Staff accounts:** list staff and add new ones (admin or sales).
- **Team performance:** per-staff counts of profiles onboarded, live now, approved, rejected, on hold, featured and edited.
- **Per-staff page:** the same stats plus a full activity history.

### Studio (P4U Studio business)
- **Studio analytics:** total studios, active studios, enquiries received, projects created, booked value and payments recorded.
- **Studios list:** studios opened, dormant, never used, usage level, type, city and booking-page status.
- **Subscriptions:** every studio subscription (via Cashfree) with plan, status, trial end and first charge, renewal, past-due date, end date, payments, full history and **MRR**. Times are shown in IST.

### Website traffic analytics
First-party analytics with sessions, page views and events (search, profile view, contact click), city-level IP geolocation from a GeoIP database, device and browser detection, and Core Web Vitals.
- **Overview:** visits, average time and contact rate, plus a **live "Right now"** panel.
- **Audience:** devices (iPhone and iPad, Android, other), a choropleth map, cities, and states and regions.
- **Funnel:** search → profile view → contact intent → contacted → sign-up, broken down by city and by device.
- **Search demand:** searches over time, searches with no results, and searches per live photographer (where demand outruns supply).
- **Photographers leaderboard:** profile views, unique visitors, call and email taps, enquiries via P4U, booking page and booked. Each photographer has a drill-down page.
- **Retention:** weekly cohorts, next-week return rate and 4-week retention.
- **Speed:** Core Web Vitals by device, network, city, operating system and landing page.
- Filters for date, channel (direct, search, social, referral, campaign, internal) and segment.
- **CSV export.**
