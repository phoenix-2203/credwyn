// Story wallets on the public testnet (scripts/seed/testnet.mjs). Addresses are public test wallets.
export const ON_CHAIN: Record<string, { name: string; address: string; story: string }[]> = {
  testnet: [
    { name: "Ada", address: "me1cjfcrwtm9t0clersckwkd7xsqqjak5tfxs5mev", story: "Two loans repaid on time, the second with a savings deposit: tier 2." },
    { name: "Chika", address: "me1hlynzz86mpm2kpg7vwwe8dm0hx8t3zt3yzt6fc", story: "Repaid late: the loan is closed, her tier stays at 0." },
    { name: "Efe", address: "me14xtpv308e9nlvke839xyc8tsjyghcjhy3zd5tm", story: "Didn't repay, so the loan was marked defaulted and her ME ID was locked. She then repaid it: the default stays on her record, and she starts again at tier 0." },
    { name: "Bayo", address: "me1ule9a4as636cme7exz4y76m9c927gdxsvt75fc", story: "Verified and new: tier 0, can borrow 2 MEC." },
  ],
};
export const RUN_RECORD = "https://github.com/phoenix-2203/credwyn/blob/main/deployments/runs/testnet-judge-20261210T215011Z.md";

// ME IDs that belong to the team (story wallets and our own), left out of the "outside the team" count so it only
// counts people we don't control. Add a team member's ME ID here before they borrow.
export const TEAM_DIDS: Record<string, string[]> = {
  testnet: [
    "2612109848812", // Ada
    "2612104035633", // Bayo
    "2612107890498", // Chika
    "2612106001305", // Efe
    "2612108325122", // Funmi (lender, KYC level 1)
    "2611263227231", // ph0enix (me19vdmf7rerv3c3rknhg5n5tduxedwrt8udrqqek)
  ],
};

// ME IDs of CHAIN's automated test wallets (config/test-wallets.json, QUESTIONS.md Q14, #108). Scripted test activity,
// never real users, so they are kept out of the same count. Wallets C and D have no ME ID and can't borrow for themselves
// (D's loans are on A's ME ID).
export const TEST_DIDS: Record<string, string[]> = {
  testnet: [
    "2612151023645", // test wallet A (me1dw4t5m8rj42dh6up2lznydcwaw7xkk2rnhe9s3), KYC 2
    "2612150434354", // test wallet B (me1yxnn233pn3lz6ukaqkqk46y59sw4eygappxzyn), KYC 1
  ],
};
