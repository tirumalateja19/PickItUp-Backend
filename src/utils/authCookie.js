import jwt from "jsonwebtoken";

export const COOKIE_NAME = "token";
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

// httpOnly: page JavaScript can never read the token. In production the cookie is
// Secure + SameSite=None so it works when the site (Netlify) and the API (Render) are
// on different domains; locally it is Lax.
const cookieOptions = () => {
  const isProduction = process.env.NODE_ENV === "production";
  return {
    httpOnly: true,
    secure: isProduction,
    sameSite: isProduction ? "none" : "lax",
  };
};

// `account` is an Admin or Partner document; the role travels in the token.
export const issueToken = (account, role) =>
  jwt.sign(
    { id: String(account._id), userName: account.userName, role },
    process.env.JWT_SECRET,
    { expiresIn: "1d" },
  );

export const setAuthCookie = (res, account, role) =>
  res.cookie(COOKIE_NAME, issueToken(account, role), {
    ...cookieOptions(),
    maxAge: ONE_DAY_MS,
  });

export const clearAuthCookie = (res) =>
  res.clearCookie(COOKIE_NAME, cookieOptions());

// What the frontend is told about the signed-in person.
export const publicUser = (account, role) => ({
  id: account._id,
  userName: account.userName,
  role,
  mustChangePassword: Boolean(account.mustChangePassword),
});
