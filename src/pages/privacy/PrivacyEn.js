// Privacy policy (translation for information): follows PrivacyDe.js section by section and is updated with it
import React from "react";
import { Bullets, Ext, H, H3, P, StorageTable } from "./elements";

const STORAGE = [
    { name: "sid", type: "Cookie (HttpOnly)", purpose: "Sign-in: keeps you signed in; contains only a random session token", duration: "up to 30 days, extended while you use the site; deleted when you sign out" },
    { name: "g_oauth", type: "Cookie (HttpOnly)", purpose: "Only during sign-in with Google: protects the sign-in process (state, PKCE)", duration: "10 minutes, deleted after sign-in" },
    { name: "language", type: "Local storage", purpose: "chosen language", duration: "until you delete it in the browser" },
    { name: "colorMode", type: "Local storage", purpose: "chosen colour scheme (light/dark)", duration: "until you delete it in the browser" },
    { name: "bending.solution.open", type: "Local storage", purpose: "whether the calculation details are expanded", duration: "until you delete it in the browser" },
    { name: "bending.lastPartId", type: "Local storage", purpose: "identifier of the part opened or saved last, so that it opens again on your next visit", duration: "until you delete it in the browser" }
];

export default function PrivacyEn() {
    return (
        <>
            <P>
                This website is a private, non-commercial project and is not operated on behalf of or in the name of any
                company.
            </P>

            <H>2. Overview</H>
            <P>
                Personal data are processed only as far as this is necessary to operate the website, for sign-in, for
                managing permissions and for the functions you use (calculations, material and machine library, saved
                parts).
            </P>
            <P>
                No data are processed for advertising, marketing or analytics. No analytics or tracking services (such as
                Google Analytics or Meta Pixel) are used. The calculations themselves run in your browser; no data are sent
                to the server for them.
            </P>

            <H>3. Provision of the website (hosting)</H>
            <P>
                The website (program files, images, fonts) is provided through the Render service (Render Services, Inc.,
                USA). When you open it, Render processes the connection data that are technically necessary, in particular
                your IP address, the date and time of access, the address requested and details of your browser and
                operating system, and may store them for a short time in server logs.
            </P>
            <P>
                The purpose is the delivery, stability and security of the website. The legal basis is Art. 6(1)(f) GDPR;
                the legitimate interest lies in secure and functional operation. Fonts are loaded from this website itself,
                not from external servers.
            </P>

            <H>4. User account and sign-in</H>
            <P>
                You need a user account to use the calculations. You can register with an email address and password or sign
                in with your Google account (section 5). The following data are stored:
            </P>
            <Bullets items={[
                "email address and name (if given)",
                "password only as a hash (scrypt method) – the password itself is not stored; if you sign in only with Google, there is no password",
                "when you sign in with Google: Google account identifier, address of your profile picture, confirmation of the email address",
                "assigned roles and permissions",
                "time of registration and of the last sign-in",
                "status of the account (active or disabled)",
                "your personal settings: language, charts shown and simulation parameters (e.g. pause, temperatures, accuracy)"
            ]} />
            <P>
                The purpose is to provide the account and to control access to the functions. The legal basis is Art. 6(1)(b)
                GDPR (use of the functions you requested).
            </P>
            <P>
                Administrators of this website (the controller and persons authorised by the controller) see in the user
                administration the name, email address, profile picture, roles, time of registration, of the last sign-in and of
                the last activity, and the number of active sign-ins. They can assign roles, disable or delete accounts and end sign-ins.
            </P>

            <H>5. Sign-in with Google</H>
            <P>
                If you choose “Sign in with Google”, you are redirected to Google (Google Ireland Limited, Gordon House,
                Barrow Street, Dublin 4, Ireland; parent company Google LLC, USA). You sign in there with Google; the
                processing by Google is governed by{" "}
                <Ext href="https://policies.google.com/privacy">Google's privacy policy</Ext>.
            </P>
            <P>
                After you give your consent at Google, this website receives from Google: your Google account identifier,
                email address (with its confirmation status), name and the address of your profile picture. If an account with
                this email address already exists, it is linked to the Google account. No further data are retrieved from your
                Google account.
            </P>
            <P>
                When it is displayed, your profile picture is loaded directly from Google's servers; Google then receives your
                IP address and technical details of your browser.
            </P>
            <P>
                Sign-in with Google is voluntary; you can use an email address and password instead. The legal basis is
                Art. 6(1)(b) GDPR.
            </P>

            <H>6. Sessions and protection against misuse</H>
            <H3>Sign-in sessions</H3>
            <P>
                A session is created when you sign in. Your browser receives a random session token in the cookie “sid”; only
                its hash is stored in the database, together with:
            </P>
            <Bullets items={[
                "IP address at sign-in",
                "details of the browser and device (user agent)",
                "time of sign-in, of the last activity and of expiry"
            ]} />
            <P>
                On your account page you see your active sign-ins (device, browser, IP address, last activity) and can end
                individual ones or all others. The purpose is to keep you signed in across several page views and to detect
                sign-ins by others. The legal basis is Art. 6(1)(b) GDPR; for the security details (IP address, device) it is
                Art. 6(1)(f) GDPR.
            </P>
            <H3>Limit on sign-in attempts</H3>
            <P>
                To protect against password guessing, failed sign-in attempts and registrations are stored for a short time
                together with the email address used or the IP address; after too many attempts sign-in is blocked temporarily.
                The legal basis is Art. 6(1)(f) GDPR (security of the accounts).
            </P>

            <H>7. Library and saved parts</H>
            <P>
                Technical data are stored in the database: materials and machines (library) and parts saved by users (name,
                sheet thickness, width, legs, bends, chosen material, orientation of the view).
            </P>
            <P>
                This library is shared: all signed-in users with access to the calculations see all saved parts. For each part{" "}
                <strong>the name of its author</strong> (if given) and the time of the last change are shown; for materials and
                machines, the name of the person who last changed them. Your email address is not shown to other users. A part can
                be changed and deleted only by its author or by a user with permission to manage the library.
            </P>
            <P>
                The purpose is joint work with the same parts and parameters and the traceability of changes. The legal basis is
                Art. 6(1)(b) GDPR and, for showing the author, Art. 6(1)(f) GDPR.
            </P>

            <H>8. Server interface and database</H>
            <P>
                Sign-in, user administration, library and parts are processed through the website's own server interface, which is
                operated at Vercel (Vercel Inc., USA). The server functions run in Frankfurt am Main, Germany (region fra1).
                Vercel processes every request to this interface, including the IP address and the transmitted data, and may keep
                technical logs.
            </P>
            <P>
                The data are stored in a PostgreSQL database of the Neon service (Neon, Inc., USA). The database server is located
                in Frankfurt am Main (data centre of Amazon Web Services, region eu-central-1).
            </P>

            <H>9. Cookies and local storage</H>
            <P>
                Only technically necessary cookies and entries in the browser's local storage are used (Section 25(2) no. 2 of the
                German TDDDG); no consent is required for them. No cookies are set for advertising or tracking.
            </P>
            <StorageTable columns={["Name", "Type", "Purpose", "Stored for"]} rows={STORAGE} />

            <H>10. Recipients</H>
            <P>Personal data are passed on only to the following service providers, which process them on my behalf or for the respective purpose:</P>
            <Bullets items={[
                "Render Services, Inc. (USA) – provision of the website",
                "Vercel Inc. (USA) – operation of the server interface, running in Frankfurt am Main",
                "Neon, Inc. (USA) – database, stored in Frankfurt am Main",
                "Google Ireland Limited / Google LLC – only for sign-in with Google and for displaying the Google profile picture"
            ]} />
            <P>
                Within the website, other signed-in users see the information on saved parts described in section 7;
                administrators see the account data described in section 4. Data are not passed on to any other third parties.
            </P>

            <H>11. Transfer to third countries</H>
            <P>
                The service providers named are based in the USA or belong to companies based in the USA; processing there is
                possible. Where a provider is certified under the EU-US Data Privacy Framework, the transfer is based on the
                adequacy decision of the European Commission (Art. 45 GDPR), otherwise on standard contractual clauses
                (Art. 46(2)(c) GDPR).
            </P>

            <H>12. Storage period</H>
            <Bullets items={[
                "User account: until the account is deleted.",
                "Sign-in sessions: until you sign out or until they expire, at most 30 days after the last extension; expired sessions are deleted regularly.",
                "Failed sign-in attempts: about 24 hours; after a successful sign-in, the attempts for this email address are deleted.",
                "Server logs at Render and Vercel: according to the periods of the respective provider, usually a few days to weeks.",
                "Saved parts, materials and machines: until they are deleted from the library."
            ]} />
            <P>
                When a user account is deleted, the account data, roles and all sessions are deleted. Parts saved by the user remain
                in the shared library, but without any link to the deleted account (the name of the author is no longer shown). If
                you would like your parts to be deleted as well, please say so. You can request the deletion of your account by
                email to the address given above.
            </P>

            <H>13. Data security</H>
            <P>
                All connections are encrypted (HTTPS). Passwords and session tokens are stored only as hashes. The session cookie
                cannot be read by scripts (HttpOnly) and is sent only to this website; requests that change data are protected
                against forgery from other sites. Access to functions and data is governed by roles and permissions.
            </P>

            <H>14. Obligation to provide data, no automated decisions</H>
            <P>
                You are not obliged to provide data. Without a user account, however, the calculations cannot be used. There is no
                automated decision-making, including profiling (Art. 22 GDPR).
            </P>

            <H>15. Your rights</H>
            <P>Subject to the legal requirements, you have the right to:</P>
            <Bullets items={[
                "access to the data stored about you (Art. 15 GDPR)",
                "rectification of inaccurate data (Art. 16 GDPR) – you can change your name and password yourself on your account page",
                "erasure (Art. 17 GDPR)",
                "restriction of processing (Art. 18 GDPR)",
                "data portability (Art. 20 GDPR)"
            ]} />
            <P>
                <strong>Right to object (Art. 21 GDPR):</strong> Where processing is based on Art. 6(1)(f) GDPR, you can object at
                any time on grounds relating to your particular situation.
            </P>
            <P>To exercise your rights, an email to the address given above is sufficient.</P>

            <H>16. Right to lodge a complaint with a supervisory authority</H>
            <P>
                You have the right to lodge a complaint with a data protection supervisory authority. The authority responsible for
                this website is the State Commissioner for Data Protection and Freedom of Information of North Rhine-Westphalia (
                <Ext href="https://www.ldi.nrw.de">www.ldi.nrw.de</Ext>).
            </P>

            <H>17. Changes to this privacy policy</H>
            <P>
                This privacy policy is adapted when the functions of the website, the service providers used or the legal
                requirements change. The current version published on this website applies.
            </P>
        </>
    );
}
