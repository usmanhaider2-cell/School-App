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
