# Parent sign-in emails (Supabase › Authentication › Emails › Templates)

Paste each subject and body into the matching template of the **MyEden SD@CMS** project. Keep `{{ .ConfirmationURL }}` exactly as written.

## Confirm signup
**Subject:** Confirm your MyEden parent account

```html
<div style="font-family:Arial,sans-serif;font-size:15px;color:#13233f;max-width:520px">
  <h2 style="color:#0b6fb8">Welcome to MyEden</h2>
  <p>Thank you for creating your MyEden parent account. Please confirm your email address to finish:</p>
  <p><a href="{{ .ConfirmationURL }}" style="background:#0b6fb8;color:#fff;padding:12px 20px;border-radius:10px;text-decoration:none;display:inline-block">Confirm my email</a></p>
  <p style="color:#5a6b85;font-size:13px">If you did not create this account, you can ignore this email.<br>MyEden Group · myedengroup.sb@gmail.com · +6016-219 1170</p>
</div>
```

## Reset password
**Subject:** Choose a new password for MyEden

```html
<div style="font-family:Arial,sans-serif;font-size:15px;color:#13233f;max-width:520px">
  <h2 style="color:#0b6fb8">Choose a new password</h2>
  <p>We received a request to change the password of your MyEden parent account. This link works for one hour:</p>
  <p><a href="{{ .ConfirmationURL }}" style="background:#0b6fb8;color:#fff;padding:12px 20px;border-radius:10px;text-decoration:none;display:inline-block">Choose a new password</a></p>
  <p style="color:#5a6b85;font-size:13px">If you did not ask for this, you can ignore this email; your password stays the same.<br>MyEden Group · myedengroup.sb@gmail.com · +6016-219 1170</p>
</div>
```
