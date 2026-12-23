# Website forms

The contact and sample-request forms post JSON to `/api/contact` and `/api/sample` (Vercel functions in `api/`). The function
checks the input, verifies reCAPTCHA with Google, then sends the email through EmailJS. The browser no longer talks to EmailJS.

**Until the steps below are done, both forms answer `503 not_configured` and no mail is sent.**

> The dashboard names below are from memory; nobody had access to your EmailJS, Google or Vercel accounts while writing this,
> and the endpoints have only been tested against mocked services. Labels may differ slightly.

## 1. Vercel environment variables

Add these in the Vercel project settings for Production, and for Preview if forms should work there. Then redeploy: changes
only apply to new deployments.

| Variable | Required | Value |
| --- | --- | --- |
| `RECAPTCHA_SECRET_KEY` | yes | Secret key belonging to the reCAPTCHA v2 site key used in `index.html` |
| `EMAILJS_PUBLIC_KEY` | yes | EmailJS public key |
| `EMAILJS_PRIVATE_KEY` | yes | EmailJS private key. Secret: never put it in the site or in git |
| `EMAILJS_SERVICE_ID` | no | Default `service_anf05h6` |
| `EMAILJS_CONTACT_TEMPLATE` | no | Default `template_contact_form` |
| `EMAILJS_SAMPLE_TEMPLATE` | no | Default `template_sample_request` |

In the reCAPTCHA admin console, the key's domain list must include every host the form runs on, including any preview host
(`vercel.app` covers all previews; remove it again after testing).

## 2. EmailJS dashboard

1. In the account's security settings, **allow API access for non-browser applications**. Otherwise EmailJS refuses calls from a
   server.
2. Create or copy the **private key**. If there is an option to require the private key for API calls, turn it on: it is what
   stops anyone from sending with the public key alone.
3. In both templates, **turn off EmailJS's own reCAPTCHA check** if it is on. A token works only once and our server has already
   used it, so EmailJS would reject every message.
4. Check that both templates exist under the IDs above and use `{{name}}` (escaped), not `{{{name}}}`, for submitted values.
5. If you use **Allowed Origins**, note that server calls send no `Origin` header. We could not check how EmailJS treats that, so
   send a test message after changing it. Review the account's sending limits as well.

## 3. Close the old hole

The old public key is in the git history and in cached copies of the site, so anyone can still use it to send mail from a
browser. Once the new forms work in production:

1. Rotate the EmailJS keys, update both variables in Vercel, and redeploy.
2. Confirm the old public key no longer sends.

If your EmailJS plan can't rotate the public key, requiring the private key (step 2.2) is the alternative.

## 4. Test

Submit both forms on the live site and check that the mail reaches info@elventech.net and that replying goes to the visitor.
If it fails, look at the function logs in Vercel (they hold reasons and status codes, never form contents):

| Response | Meaning |
| --- | --- |
| `400 captcha` | Google refused the token (expired, already used, or from a different site key) |
| `403 origin` | The page's host differs from the API's host |
| `429 rate_limited` | More than 5 attempts in 10 minutes from one IP |
| `502 delivery` | Google or EmailJS failed or timed out; the log says which |
| `503 not_configured` | A variable is missing, or Google refused `RECAPTCHA_SECRET_KEY`; the log says which |

## Rate limiting

The built-in limit is best effort. It is kept in memory per running function instance, so it resets on cold starts and isn't
shared between instances. For a durable limit, add a rate-limit rule for `/api/` in the Vercel Firewall (availability depends on
your plan).

## Development

`npm test` runs the tests with all network calls mocked. `.env.example` lists the variables.
