//! Shape of `deployments/<network>.json`. CHAIN writes it (deploy script); PRODUCT reads it.
use cosmwasm_schema::cw_serde;

#[cw_serde]
pub struct ContractRef {
    pub code_id: u64,
    pub address: String,
}

#[cw_serde]
pub struct Deployment {
    /// e.g. `devnet`, `testnet`.
    pub network: String,
    pub chain_id: String,
    pub rpc: String,
    pub rest: String,
    /// Block explorer base URL for tx links, if the network has one.
    pub explorer: Option<String>,
    pub interface_version: String,
    pub passport: ContractRef,
    pub pool: ContractRef,
    pub partner_demo: ContractRef,
    /// Second pool with minutes-long loans for judge mode, writing to the same Passport. Optional.
    pub judge_pool: Option<ContractRef>,
    /// Unix seconds.
    pub deployed_at: u64,
}
