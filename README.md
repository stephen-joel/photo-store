# Photo store

A multi-page shop for licensing your own photographs. Static site (GitHub Pages) plus Supabase (database, storage, login, payments function). Payments run through Paystack (M-Pesa and cards, KES).

Pages: home, gallery, photo, cart, downloads, licences, about, contact, studio (owner only).

## Go live

1. **GitHub.** Create a public repository called `photo-store` and upload everything in this folder, keeping the folders. Then Settings > Pages > Deploy from a branch > `main`, `/ (root)`. Your site appears at `https://YOURNAME.github.io/photo-store/`.
2. **Your login.** In the Supabase dashboard for the `photo-store` project: Authentication > Users > Add user (tick auto confirm). Then in the SQL editor run, with your email:
   `insert into public.admins select id from auth.users where email = 'YOU@example.com';`
   Also turn off "Allow new users to sign up" under Authentication > Sign In / Providers.
3. **Store address.** Open `admin.html` on your live site, sign in, and save the site address.
4. **Payments.** Create a Paystack account. In Supabase, Edge Functions > Secrets, add `PAYSTACK_SECRET_KEY` (start with the `sk_test_` key). In Paystack > Settings > API Keys & Webhooks, set the webhook URL to
   `https://ndlylfsnarmyfqqhmsum.supabase.co/functions/v1/shop`
5. **Photos.** Upload them in the studio. Drawn sample frames disappear after the first one.

## Change the name

Edit `BRAND` in `js/config.js`. Rewrite `about.html` in your own words.

## Good to know

- Originals are in a private bucket. Buyers get one-hour signed links after payment is verified.
- Public previews are resized and watermarked in your browser before upload.
- Anyone holding a buyer's download page link can use it.
- No download email is sent; buyers keep the page link, and you can reopen it from the studio's order list.
- Free Supabase projects pause after a week without activity and have limited storage.
- Never put a `sk_` or service role key in this repository.
