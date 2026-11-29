/**
 * Plain-language privacy policy and terms (spec §13). Written as a starting TEMPLATE for the owner: it describes what
 * the app actually does, but it is not legal advice and should be reviewed by someone qualified before public launch,
 * especially because the audience may include children (COPPA, GDPR-K and similar rules).
 */

const UPDATED = '30 November 2026';

function TemplateNote() {
  return (
    <p className="af-legal-note small">
      Draft for review: this page explains how AvatarForge works in plain words. The app owner should have it checked before public launch.
    </p>
  );
}

function Privacy() {
  return (
    <>
      <h1>Privacy policy</h1>
      <p className="muted small">Last updated {UPDATED}</p>
      <TemplateNote />
      <h2>The short version</h2>
      <ul>
        <li>You can use AvatarForge without an account. Then everything stays on your phone.</li>
        <li>If you make an account, we store your email address and backups of your designs so you can get them back.</li>
        <li>Only you can see your designs. We don’t sell your data, show ads, or have public profiles or messages.</li>
        <li>You can delete your account and all your cloud data at any time from Profile.</li>
      </ul>
      <h2>What is stored on your phone</h2>
      <p>
        Your designs, the pictures you add, version history, export history, collections and tutorial progress are saved in your browser’s storage
        on this phone. They don’t leave the phone unless you sign in to back them up, or you share an exported file yourself.
      </p>
      <h2>What is stored in the cloud (only with an account)</h2>
      <ul>
        <li>Your email address and password (the password is stored securely by our sign-in provider; we never see it).</li>
        <li>Your designs, their pictures and the last 20 cloud versions of each design.</li>
        <li>No real name, birthday, address, phone number or location is collected.</li>
      </ul>
      <p>
        Cloud data is stored with Supabase (our database and sign-in provider) and protected so that each account can only reach its own data.
        The app itself is served by GitHub Pages.
      </p>
      <h2>Roblox</h2>
      <p>
        AvatarForge isn’t made by or connected to Roblox. It never asks for your Roblox password or login cookie. When you publish, you upload your
        file to Roblox yourself, and Roblox’s own privacy policy applies there.
      </p>
      <h2>Children</h2>
      <p>
        AvatarForge is made to be safe for young creators: no ads, no chat, no public profiles, and as little personal information as possible. If
        you are under the age where your country requires a parent’s permission to make online accounts, ask a parent or guardian before signing
        up. You can always use the app without an account.
      </p>
      <h2>Deleting your data</h2>
      <p>
        Profile → Delete account removes your account and everything stored for it in the cloud. Designs on your phone stay until you delete them
        or clear the browser’s data.
      </p>
      <h2>Contact</h2>
      <p>Questions about privacy: contact the AvatarForge owner through the project’s GitHub page.</p>
    </>
  );
}

function Terms() {
  return (
    <>
      <h1>Terms of use</h1>
      <p className="muted small">Last updated {UPDATED}</p>
      <TemplateNote />
      <h2>Using AvatarForge</h2>
      <p>AvatarForge is a free tool for designing Roblox classic clothing. Use it kindly and lawfully.</p>
      <h2>Your designs are yours</h2>
      <p>
        You own what you make. The starter templates are free to use and change, including for items you sell. Only upload pictures you have the
        right to use: don’t copy other people’s art, logos or brands.
      </p>
      <h2>Roblox</h2>
      <p>
        Roblox decides who can upload, what it costs, what passes moderation and what appears in the Marketplace. AvatarForge doesn’t upload for you,
        can’t promise an item will be approved, and doesn’t receive any part of your sales.
      </p>
      <h2>Previews</h2>
      <p>The 3D preview is a guide. Roblox may show clothing slightly differently.</p>
      <h2>Backups</h2>
      <p>
        We work hard to keep your designs safe, but no service is perfect. Export important designs as backup files (Publish → backup) now and then.
      </p>
      <h2>Changes</h2>
      <p>If these terms change, the app will show the new date at the top of this page.</p>
    </>
  );
}

export function LegalScreen({ page }: { page: 'privacy' | 'terms' }) {
  return (
    <main className="af-screen">
      <header className="af-screen-header">
        <a href="#/profile" className="af-btn af-btn--ghost">
          ← Profile
        </a>
      </header>
      <article className="af-legal">{page === 'privacy' ? <Privacy /> : <Terms />}</article>
    </main>
  );
}
