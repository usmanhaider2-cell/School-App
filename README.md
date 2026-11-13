# Hussain High School Portal

Install dependencies with `npm install`.

## Local demo

Run `npm run dev` and open [the portal](http://127.0.0.1:3002/portal).
Use an existing sample account such as `admin@northstar.edu` with the password
`Northstar@2026`, or create a student account using the sign-up link.
The demo listens on localhost, uses sample data, and resets changes when restarted.

## School database

Run `npm run dev:school` to work with the configured school database on port 3001.
This mode uses the existing account sign-in. Run `npm run build` before starting
the production server with `NODE_ENV=production` and `npm start`.
