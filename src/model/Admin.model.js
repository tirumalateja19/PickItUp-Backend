import mongoose from "mongoose";
import validator from "validator";
const adminSchema = new mongoose.Schema(
  {
    userName: {
      type: String,
      trim: true,
      unique: true,
      required: true,
    },
    password: {
      type: String,
      trim: true,
      required: true,
      validate(value) {
        if (!validator.isStrongPassword(value)) {
          throw new Error("Weak Password");
        }
      },
    },
    contactNumber: {
      type: String,
      trim: true,
      required: true,
      maxLength: 10,
    },
    // true while the person is still using a temporary password given by an admin
    mustChangePassword: {
      type: Boolean,
      default: false,
    },
    // set whenever the password changes; tokens issued before it stop working
    passwordChangedAt: Date,
  },
  { timestamps: true },
);
const Admin = mongoose.model("Admin", adminSchema);
export default Admin;
