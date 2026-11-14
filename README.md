# Hussain High School Portal

Install dependencies with `npm install`.

## Local demo

Run `npm run dev` and open [the portal](http://127.0.0.1:3002/portal).
Sign in with an existing school account. The local demo reads the configured
database and keeps changes in memory; changes reset when the server restarts.

Full-access administrators can use **User Accounts** to create or update other
administrator accounts. Each module can be set to **View** or **Manage**;
unselected modules are unavailable. Only a full-access administrator can grant
or change administrator permissions. Access is enforced by the server, and
changing an administrator's permissions closes that account's active sessions.

## School database

Run `npm run dev:school` to work with the configured school database on port 3001.
This mode uses the existing account sign-in. Run `npm run build` before starting
the production server with `NODE_ENV=production` and `npm start`.

## Student signup and password recovery

Copy the mail settings from .env.example into your local .env or hosting
environment. Set APP_URL to the public HTTPS origin students use to open the
portal, SMTP_URL to your provider's authenticated SMTP URL, and SMTP_FROM to
a sender address authorized by that provider. Restart the school server after
changing these settings.

Students select **Create an account**, enter their email, and open the
verification link to finish setting up their account. The link expires after
30 minutes and can be used once. To enroll a verified student, school staff
can open **User Accounts**, select **Add Student**, and enter the same email
address with the student’s enrollment details.
Password recovery sends a code to the account's email address.

In the localhost demo, the verification link and recovery code are shown
in the portal for testing. Demo changes stay in memory.
