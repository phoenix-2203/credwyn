//! ME chain queries for Credwyn contracts.
//!
//! Spike C1 (DECISIONS.md, 2026-12-07): requests are protobuf; responses are proto-JSON with the
//! original field names, enums as strings, defaults included, e.g.
//! `{"info":{"did":"0000000000001","address":"me1…","pubkey":"…","status":"DID_STATUS_ACTIVE","regionId":"","kycLevel":"KYC_LEVEL_TWO","sub_account":""}}`.
//! An address without an ME ID makes the query fail with `codespace: did, code: 111`.
//! `Query/Did` does not resolve sub-accounts.

use cosmwasm_std::{
    from_json, to_json_vec, Binary, ContractResult, Empty, QuerierWrapper, QueryRequest, StdError,
    StdResult, SystemResult,
};
use serde::{Deserialize, Serialize};

pub const DID_QUERY_PATH: &str = "/metaearth.did.Query/Did";
/// Error the did module returns when the address has no ME ID.
const DID_NOT_FOUND: &str = "codespace: did, code: 111";

pub const DID_STATUS_ACTIVE: &str = "DID_STATUS_ACTIVE";

/// `DidInfo` as the chain returns it. Field names follow the proto file exactly.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq, Default)]
pub struct DidInfo {
    #[serde(default)]
    pub did: String,
    #[serde(default)]
    pub address: String,
    #[serde(default)]
    pub pubkey: String,
    #[serde(default)]
    pub status: String,
    #[serde(default, rename = "regionId")]
    pub region_id: String,
    #[serde(default, rename = "kycLevel")]
    pub kyc_level: String,
    #[serde(default)]
    pub sub_account: String,
}

#[derive(Serialize, Deserialize)]
struct QueryDidResponse {
    info: DidInfo,
}

impl DidInfo {
    pub fn is_active(&self) -> bool {
        self.status == DID_STATUS_ACTIVE
    }

    /// `KYC_LEVEL_NONE` = 0 … `KYC_LEVEL_FOUR` = 4. Unknown strings count as 0.
    pub fn kyc_level_number(&self) -> u8 {
        kyc_level_number(&self.kyc_level)
    }
}

pub fn kyc_level_number(level: &str) -> u8 {
    match level {
        "KYC_LEVEL_ONE" => 1,
        "KYC_LEVEL_TWO" => 2,
        "KYC_LEVEL_THREE" => 3,
        "KYC_LEVEL_FOUR" => 4,
        _ => 0,
    }
}

pub fn kyc_level_name(level: u8) -> &'static str {
    match level {
        1 => "KYC_LEVEL_ONE",
        2 => "KYC_LEVEL_TWO",
        3 => "KYC_LEVEL_THREE",
        4 => "KYC_LEVEL_FOUR",
        _ => "KYC_LEVEL_NONE",
    }
}

/// The ME ID of `address`, or `None` if it has none. Other failures are errors.
pub fn query_did(querier: &QuerierWrapper, address: &str) -> StdResult<Option<DidInfo>> {
    let request: QueryRequest<Empty> = QueryRequest::Stargate {
        path: DID_QUERY_PATH.to_string(),
        data: Binary(proto_string_field(1, address)),
    };
    let raw = to_json_vec(&request)?;
    match querier.raw_query(&raw) {
        SystemResult::Ok(ContractResult::Ok(bin)) => {
            let resp: QueryDidResponse = from_json(&bin)?;
            if resp.info.did.is_empty() {
                Ok(None)
            } else {
                Ok(Some(resp.info))
            }
        }
        SystemResult::Ok(ContractResult::Err(e)) if e.contains(DID_NOT_FOUND) => Ok(None),
        SystemResult::Ok(ContractResult::Err(e)) => {
            Err(StdError::generic_err(format!("ME ID query failed: {e}")))
        }
        SystemResult::Err(e) => Err(StdError::generic_err(format!("ME ID query failed: {e:?}"))),
    }
}

fn varint(mut v: u64, out: &mut Vec<u8>) {
    while v >= 0x80 {
        out.push((v as u8) | 0x80);
        v >>= 7;
    }
    out.push(v as u8);
}

/// Protobuf length-delimited field (wire type 2).
pub fn proto_string_field(field: u32, s: &str) -> Vec<u8> {
    let mut out = Vec::with_capacity(s.len() + 3);
    varint(((field as u64) << 3) | 2, &mut out);
    varint(s.len() as u64, &mut out);
    out.extend_from_slice(s.as_bytes());
    out
}

/// Protobuf varint field (wire type 0).
pub fn proto_uint64_field(field: u32, v: u64) -> Vec<u8> {
    let mut out = Vec::new();
    varint((field as u64) << 3, &mut out);
    varint(v, &mut out);
    out
}

#[cfg(any(test, feature = "testing"))]
pub mod testing;

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testing::{mock_did, MeMockQuerier};
    use cosmwasm_std::testing::MockQuerier;

    #[test]
    fn proto_encoding() {
        assert_eq!(
            proto_string_field(1, "me1"),
            vec![0x0a, 3, b'm', b'e', b'1']
        );
        assert_eq!(proto_uint64_field(2, 300), vec![0x10, 0xac, 0x02]);
    }

    #[test]
    fn parses_the_real_chain_response() {
        // Copied from the devnet in spike C1.
        let raw = r#"{"info":{"did":"0000000000001","address":"me139mq752delxv78jvtmwxhasyrycufsvr0mue6u","pubkey":"{\"@type\":\"/ethermint.crypto.v1.ethsecp256k1.PubKey\",\"key\":\"Aggm+J77xeXPyJMOnpdtEu+nmCG/ia9zudrm3kGs722z\"}","status":"DID_STATUS_ACTIVE","regionId":"","kycLevel":"KYC_LEVEL_TWO","sub_account":""}}"#;
        let r: QueryDidResponse = from_json(raw.as_bytes()).unwrap();
        assert_eq!(r.info.did, "0000000000001");
        assert!(r.info.is_active());
        assert_eq!(r.info.kyc_level_number(), 2);
    }

    #[test]
    fn query_did_found_and_missing() {
        let q = MeMockQuerier::new(MockQuerier::new(&[])).with_did(mock_did("me1alice", "100", 2));
        let w = QuerierWrapper::<Empty>::new(&q);
        let info = query_did(&w, "me1alice").unwrap().unwrap();
        assert_eq!(info.did, "100");
        assert_eq!(query_did(&w, "me1nobody").unwrap(), None);
    }

    #[test]
    fn kyc_names_round_trip() {
        for n in 0..=4 {
            assert_eq!(kyc_level_number(kyc_level_name(n)), n);
        }
    }
}
