import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import Admin from "../model/Admin.model.js";
import Partner from "../model/Partner.model.js";
import { clearAuthCookie } from "../utils/authCookie.js";

// A person with a temporary password may only look at their own profile, change the
// password and sign out. Everything else is refused until they have changed it.
// Checking it here covers every route, including future ones.
const ALLOWED_WHILE_TEMPORARY = [
  "GET /api/auth/me",
  "PATCH /api/auth/change-password",
  "POST /api/auth/logout",
];

const MODELS = { admin: Admin, partner: Partner };

// Checks the login cookie and loads the account from the database on EVERY request, so
// deactivating a partner or changing a password takes effect immediately instead of
// when the token expires.
const userAuth = async (req, res, next) => {
  try {
    const { token } = req.cookies;
    if (!token) {
      return res.status(401).json({ message: "Please login" });
    }

    let decoded;
    try {
      decoded = jwt.verify(token, process.env.JWT_SECRET);
    } catch (err) {
      if (err.name === "TokenExpiredError") {
        return res
          .status(401)
          .json({ message: "Session expired, please login again" });
      }
      return res.status(401).json({ message: "Invalid token" });
    }

    const Model = MODELS[decoded.role];
    if (!Model || !mongoose.Types.ObjectId.isValid(decoded.id)) {
      return res.status(401).json({ message: "Invalid token" });
    }

    const account = await Model.findById(decoded.id).select(
      "userName isDeactivated mustChangePassword passwordChangedAt",
    );
    if (!account) {
      return res.status(401).json({ message: "Invalid token" });
    }
    if (account.isDeactivated) {
      clearAuthCookie(res);
      return res.status(403).json({ message: "Access denied" });
    }
    if (
      account.passwordChangedAt &&
      decoded.iat < Math.floor(account.passwordChangedAt.getTime() / 1000)
    ) {
      clearAuthCookie(res);
      return res
        .status(401)
        .json({ message: "Your password was changed. Please login again" });
    }
    if (
      account.mustChangePassword &&
      !ALLOWED_WHILE_TEMPORARY.includes(`${req.method} ${req.path}`)
    ) {
      return res.status(403).json({
        message: "Please change your password first",
        mustChangePassword: true,
      });
    }

    // same shape the routes have always used (id is a string)
    req.user = {
      id: String(account._id),
      userName: account.userName,
      role: decoded.role,
      mustChangePassword: Boolean(account.mustChangePassword),
    };
    next();
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Something went wrong. Please try again." });
  }
};

export default userAuth;
