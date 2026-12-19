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
    "2508025159339", // Investorquab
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

// Wallets without an ME ID of their own (lenders, keepers, agents) that belong to the team or its test runs, so the
// activity page can tell them apart from testers. Deploy wallets: CHAIN's (pool top-ups) and PRODUCT's seed wallet.
export const TEAM_ADDRESSES: Record<string, string[]> = {
  testnet: [
    "me1wqk6n7fu5ywkukfplu4u7tj50a7nk8gz2t9kt6", // CHAIN deploy wallet
    "me1pzykhdgpj0qrke57s3gkugfl7w3p9f9rheavtt", // PRODUCT seed/deploy wallet
    "me19vdmf7rerv3c3rknhg5n5tduxedwrt8udrqqek", // ph0enix
    "me1h80l3enqt4h4fjzw6hfn6dlm250nsnwlvwpa04", // keeper (app/deploy/keeper.sh): marks overdue loans
  ],
};
export const TEST_ADDRESSES: Record<string, string[]> = {
  testnet: [
    "me1dw4t5m8rj42dh6up2lznydcwaw7xkk2rnhe9s3", // test wallet A
    "me1yxnn233pn3lz6ukaqkqk46y59sw4eygappxzyn", // test wallet B
    "me1n3wnl04yy98nwup8eqy7m3g9wftz94uaee58j4", // test wallet C
    "me1ykm32smjfz8m69man6m9l044ukefd8th62p22q", // test wallet D (A's bot)
  ],
};
