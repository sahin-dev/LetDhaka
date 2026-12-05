import { z } from "zod";
import { MARITAL_STATUS } from "./constants";

/**
 * Tenant information form (ভাড়াটিয়া তথ্য ফরম) that Dhaka Metropolitan Police ask every landlord to file
 * at the local thana. Reported fields: current and permanent address, profession, NID or passport,
 * date of birth, mobile, a photograph, household members, house help and driver.
 * The DMP may change the form; the printed copy leaves room for anything the thana adds.
 */
const text = (max: number) => z.string().trim().max(max).default("");
const phone = z
  .string()
  .trim()
  .max(20)
  .regex(/^[+\d\s-]*$/, "Use digits only for phone numbers")
  .default("");
const nid = z
  .string()
  .trim()
  .regex(/^(\d{10}|\d{13}|\d{17})?$/, "An NID has 10, 13 or 17 digits")
  .default("");

const Person = z.object({
  name: text(80),
  nid,
  phone,
  permanentAddress: text(200),
});

export const PoliceFormInput = z.object({
  fullName: z.string().trim().min(2, "Enter your full name").max(80),
  fatherName: z.string().trim().min(2, "Enter your father’s name").max(80),
  motherName: text(80),
  dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter your date of birth"),
  maritalStatus: z.enum(Object.keys(MARITAL_STATUS) as [keyof typeof MARITAL_STATUS, ...(keyof typeof MARITAL_STATUS)[]]),
  occupation: z.string().trim().min(2, "Enter your occupation").max(80),
  workplace: text(200),
  permanentAddress: z.string().trim().min(10, "Enter your permanent address in full").max(300),
  nid,
  passportNo: text(20),
  email: z.string().trim().max(120).email("Check the email address").or(z.literal("")).default(""),
  emergency: z.object({ name: text(80), relation: text(40), phone, address: text(200) }),
  members: z
    .array(z.object({ name: z.string().trim().min(1).max(80), age: z.number().int().min(0).max(120).nullable(), relation: text(40), occupation: text(80), phone }))
    .max(15)
    .default([]),
  houseHelp: Person.nullable().default(null),
  driver: Person.nullable().default(null),
  previousLandlord: z.object({ name: text(80), phone, address: text(200) }),
  leavingReason: text(200),
});
export type PoliceForm = z.infer<typeof PoliceFormInput>;

export function blankPoliceForm(prefill: Partial<PoliceForm> = {}): PoliceForm {
  return {
    fullName: "",
    fatherName: "",
    motherName: "",
    dateOfBirth: "",
    maritalStatus: "married",
    occupation: "",
    workplace: "",
    permanentAddress: "",
    nid: "",
    passportNo: "",
    email: "",
    emergency: { name: "", relation: "", phone: "", address: "" },
    members: [],
    houseHelp: null,
    driver: null,
    previousLandlord: { name: "", phone: "", address: "" },
    leavingReason: "",
    ...prefill,
  };
}

/** Either an NID or a passport number is needed. */
export function policeFormProblems(f: PoliceForm) {
  const out: string[] = [];
  if (!f.nid && !f.passportNo) out.push("Enter your NID number or, if you have none, your passport number.");
  if (!f.emergency.name || !f.emergency.phone) out.push("Add an emergency contact with a phone number.");
  return out;
}
