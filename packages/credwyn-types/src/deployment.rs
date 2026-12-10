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
    /// Second pool with minutes-long loans for judge mode. Optional. From v1.2.0 it writes to `judge_passport`
    /// when that is set (QUESTIONS.md Q09), so judge-mode tiers never count in the main pool.
    pub judge_pool: Option<ContractRef>,
    /// v1.2.0: the judge pool's own Passport. Optional; absent means the judge pool uses `passport`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub judge_passport: Option<ContractRef>,
    /// v1.2.0: a partner demo reading `judge_passport`, for the badge in judge mode. Optional.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub judge_partner_demo: Option<ContractRef>,
    /// Unix seconds.
    pub deployed_at: u64,
}
