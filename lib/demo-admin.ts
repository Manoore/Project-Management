// Explicitly requested evaluation account. Disable with ENABLE_DEMO_ADMIN=false.
// This is a deliberately shared demo credential, never a production administrator.
export const DEMO_ADMIN_EMAIL = "admin@pmp.com";
export const DEMO_ADMIN_NAME = "PeopleFlow Demo Admin";
export const DEMO_ADMIN_HASH = "ed90ab3a40d36f9f06a60109c3663ddd:bcb5e461916c050bde38413dc379e4d909fadf57143e1ab95d2aa54f29f8f3e3905de88cb3adc70fe298749a628e23c7d4114bf660314e0da27a4cda57cbf653";

// Deliberately shared evaluation credentials. Seed once; never overwrite edits.
export const DEMO_USERS = [
  {
    email: "manager@pmp.com", name: "PeopleFlow Demo Manager", displayName: "Demo Manager",
    initials: "DM", accessRole: "manager", role: "Demo manager",
    passwordHash: "734e0be51c376708e5c69645985c864b:429af17786e646057b5330ea1a32d775a1d59246f8ad77f37b1f22d7bee322a7fb0acb7f502496de3a7a6b257c1ac5d0f758dd7d31e750b9e0db5577f928b074",
  },
  {
    email: "employee@pmp.com", name: "PeopleFlow Demo Employee", displayName: "Demo Employee",
    initials: "DE", accessRole: "member", role: "Demo employee",
    passwordHash: "532c9c9fd36091d38f8e5d4a0abd743b:7f9899553b70df5b95208653e141446b53d5d2854e9681154564c093588dbbb1938e8dca4c7ddb6e8caa068dc99416590ec3eeb3059dc0fd3e1574fa0a7ca6eb",
  },
] as const;
export const DEMO_EMAILS: readonly string[] = [DEMO_ADMIN_EMAIL, ...DEMO_USERS.map(user => user.email)];
export const DEMO_NAMES: readonly string[] = [DEMO_ADMIN_NAME, ...DEMO_USERS.map(user => user.name)];
