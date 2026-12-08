//! ME chain queries for Credwyn contracts.
//!
//! Spike C1 (DECISIONS.md, 2026-12-07): requests are protobuf; responses are proto-JSON with the
//! original field names, enums as strings, defaults included, e.g.
//! `{"info":{"did":"0000000000001","address":"me1…","pubkey":"…","status":"DID_STATUS_ACTIVE","regionId":"","kycLevel":"KYC_LEVEL_TWO","sub_account":""}}`.
//! An address without an ME ID makes the query fail with `codespace: did, code: 111`.
//! `Query/Did` does not resolve sub-accounts.

use cosmwasm_std::{
    from_json, to_json_vec, Binary, Coin, ContractResult, Empty, QuerierWrapper, QueryRequest,
    StdError, StdResult, SystemError, SystemResult,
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

// ---------------------------------------------------------------------------------------------
// Fixed deposits (savings boost)
// ---------------------------------------------------------------------------------------------

/// The fixed-deposit query contracts may call on me-hub @ 1e9eff8 (our devnet image).
pub const FIXED_DEPOSIT_QUERY_PATH: &str = "/metaearth.wstaking.Query/FixedDeposit";
/// The one contracts may call from me-hub v2.0.20 (d5d0e10, the public testnet in Dec 2026). Same request and
/// response, but it only finds deposits opened with `MsgDoFixedDepositForSctPrompt` (`med tx wstaking
/// deposit-fixed-for-sct-prompt`); other deposits answer "not found" (QUESTIONS.md P10).
pub const FIXED_DEPOSIT_FOR_CONTRACTS_QUERY_PATH: &str =
    "/metaearth.wstaking.Query/FixedDepositForSctPrompt";
/// Tried in this order; a path the chain doesn't allow is skipped.
pub const FIXED_DEPOSIT_QUERY_PATHS: [&str; 2] = [
    FIXED_DEPOSIT_FOR_CONTRACTS_QUERY_PATH,
    FIXED_DEPOSIT_QUERY_PATH,
];
/// wasmd's message for a Stargate path that isn't on the chain's allow-list.
const PATH_NOT_ALLOWED: &str = "path is not allowed from the contract";
/// Error the staking module returns when there is no deposit with that id.
const FIXED_DEPOSIT_NOT_FOUND: &str = "codespace: staking, code: 1115";

/// The parts of ME's `FixedDeposit` the boost needs. Expected JSON (QUESTIONS.md P05: inferred from
/// the encoding seen for `Query/Did`, not yet seen on chain):
/// `{"FixedDeposit":{"id":"1","account":"me1…","principal":{"denom":"umec","amount":"…"},…,"end_time":"2026-12-20T10:00:00Z",…}}`
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct FixedDeposit {
    #[serde(default)]
    pub account: String,
    pub principal: Coin,
    /// RFC3339, as proto-JSON writes `google.protobuf.Timestamp`.
    pub end_time: String,
}

#[derive(Serialize, Deserialize)]
struct QueryFixedDepositResponse {
    #[serde(rename = "FixedDeposit")]
    fixed_deposit: FixedDeposit,
}

impl FixedDeposit {
    /// `end_time` as unix seconds.
    pub fn end_seconds(&self) -> StdResult<u64> {
        parse_rfc3339_seconds(&self.end_time)
    }
}

/// Fixed deposit `id`, or `None` if there is none. ME looks deposits up by id only and ignores
/// `address` (spike C1-4), so callers must check `account` themselves. Works on both chain versions:
/// tries [`FIXED_DEPOSIT_QUERY_PATHS`] in order and skips a path the chain doesn't allow contracts to call.
pub fn query_fixed_deposit(
    querier: &QuerierWrapper,
    address: &str,
    id: u64,
) -> StdResult<Option<FixedDeposit>> {
    let mut data = proto_string_field(1, address);
    data.extend(proto_uint64_field(2, id));
    let mut refused = Vec::new();
    for path in FIXED_DEPOSIT_QUERY_PATHS {
        let request: QueryRequest<Empty> = QueryRequest::Stargate {
            path: path.to_string(),
            data: Binary(data.clone()),
        };
        match querier.raw_query(&to_json_vec(&request)?) {
            SystemResult::Ok(ContractResult::Ok(bin)) => {
                let resp: QueryFixedDepositResponse = from_json(&bin)?;
                return Ok(Some(resp.fixed_deposit));
            }
            SystemResult::Ok(ContractResult::Err(e)) if e.contains(FIXED_DEPOSIT_NOT_FOUND) => {
                return Ok(None)
            }
            SystemResult::Err(SystemError::UnsupportedRequest { kind }) => refused.push(kind),
            SystemResult::Ok(ContractResult::Err(e)) if e.contains(PATH_NOT_ALLOWED) => {
                refused.push(e)
            }
            SystemResult::Ok(ContractResult::Err(e)) => {
                return Err(StdError::generic_err(format!(
                    "fixed deposit query failed: {e}"
                )))
            }
            SystemResult::Err(e) => {
                return Err(StdError::generic_err(format!(
                    "fixed deposit query failed: {e:?}"
                )))
            }
        }
    }
    Err(StdError::generic_err(format!(
        "no fixed deposit query is allowed on this chain: {}",
        refused.join("; ")
    )))
}

/// Parses `YYYY-MM-DDTHH:MM:SS[.fraction](Z|±HH:MM)` to unix seconds (fraction dropped).
pub fn parse_rfc3339_seconds(s: &str) -> StdResult<u64> {
    let err = || StdError::generic_err(format!("bad timestamp: {s}"));
    let b = s.as_bytes();
    if b.len() < 20
        || b[4] != b'-'
        || b[7] != b'-'
        || b[10] != b'T'
        || b[13] != b':'
        || b[16] != b':'
    {
        return Err(err());
    }
    let num = |from: usize, to: usize| -> StdResult<i64> {
        s.get(from..to)
            .and_then(|x| x.parse::<i64>().ok())
            .ok_or_else(err)
    };
    let (year, month, day) = (num(0, 4)?, num(5, 7)?, num(8, 10)?);
    let (hour, min, sec) = (num(11, 13)?, num(14, 16)?, num(17, 19)?);
    if !(1..=12).contains(&month) || !(1..=31).contains(&day) || hour > 23 || min > 59 || sec > 60 {
        return Err(err());
    }
    let mut i = 19;
    if b.get(i) == Some(&b'.') {
        i += 1;
        while b.get(i).is_some_and(|c| c.is_ascii_digit()) {
            i += 1;
        }
    }
    let offset = match b.get(i) {
        Some(b'Z') | Some(b'z') if i + 1 == b.len() => 0,
        Some(sign @ (b'+' | b'-')) if i + 6 == b.len() && b[i + 3] == b':' => {
            let o = num(i + 1, i + 3)? * 3600 + num(i + 4, i + 6)? * 60;
            if *sign == b'+' {
                o
            } else {
                -o
            }
        }
        _ => return Err(err()),
    };
    // Days from civil date (Howard Hinnant's algorithm).
    let y = if month <= 2 { year - 1 } else { year };
    let era = if y >= 0 { y } else { y - 399 } / 400;
    let yoe = y - era * 400;
    let mp = (month + 9) % 12;
    let doy = (153 * mp + 2) / 5 + day - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    let days = era * 146_097 + doe - 719_468;
    let secs = days * 86_400 + hour * 3600 + min * 60 + sec - offset;
    u64::try_from(secs).map_err(|_| err())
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
    fn parses_rfc3339() {
        assert_eq!(parse_rfc3339_seconds("1970-01-01T00:00:00Z").unwrap(), 0);
        assert_eq!(
            parse_rfc3339_seconds("2026-12-07T23:20:00Z").unwrap(),
            1_796_685_600
        );
        assert_eq!(
            parse_rfc3339_seconds("2026-12-07T23:20:00.123456789Z").unwrap(),
            1_796_685_600
        );
        assert_eq!(
            parse_rfc3339_seconds("2026-12-08T00:20:00+01:00").unwrap(),
            1_796_685_600
        );
        assert_eq!(
            parse_rfc3339_seconds("2024-02-29T00:00:00Z").unwrap(),
            1_709_164_800
        );
        for bad in [
            "",
            "2026-12-07",
            "2026-13-07T00:00:00Z",
            "2026-12-07T00:00:00",
            "2026-12-07 00:00:00Z",
        ] {
            assert!(parse_rfc3339_seconds(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn parses_the_expected_fixed_deposit_response() {
        let raw = r#"{"FixedDeposit":{"id":"7","account":"me1alice","principal":{"denom":"umec","amount":"2000000000"},"interest":{"denom":"umec","amount":"1"},"start_time":"2026-12-01T00:00:00Z","end_time":"2026-12-31T00:00:00Z","term":"1","rate":"0.100000000000000000","region_id":"me_earth"}}"#;
        let r: QueryFixedDepositResponse = from_json(raw.as_bytes()).unwrap();
        assert_eq!(r.fixed_deposit.account, "me1alice");
        assert_eq!(r.fixed_deposit.principal.amount.u128(), 2_000_000_000);
        assert_eq!(
            r.fixed_deposit.end_seconds().unwrap(),
            parse_rfc3339_seconds("2026-12-31T00:00:00Z").unwrap()
        );
    }

    #[test]
    fn parses_the_chains_real_fixed_deposit_shape() {
        // P05: the shape Abayomi saw on a test chain (first deposit id 0, nanosecond timestamps),
        // wrapped as QueryGetFixedDepositResponse (a single deposit, not the by-account list).
        let raw = r#"{"FixedDeposit":{"id":"0","account":"me1alice","principal":{"denom":"umec","amount":"4000000000"},"interest":{"denom":"umec","amount":"16438356"},"start_time":"2026-12-07T23:39:52.372205081Z","end_time":"2027-01-06T23:39:52.372205081Z","term":"30","rate":"0.050000000000000000"}}"#;
        let r: QueryFixedDepositResponse = from_json(raw.as_bytes()).unwrap();
        assert_eq!(r.fixed_deposit.principal.amount.u128(), 4_000_000_000);
        assert_eq!(
            r.fixed_deposit.end_seconds().unwrap(),
            parse_rfc3339_seconds("2027-01-06T23:39:52Z").unwrap()
        );
    }

    #[test]
    fn fixed_deposit_id_zero_is_sent_and_found() {
        // proto3 would normally omit a zero field; we send it explicitly and the chain reads 0 either way.
        let mut data = proto_string_field(1, "me1alice");
        data.extend(proto_uint64_field(2, 0));
        assert_eq!(data[data.len() - 2..], [0x10, 0x00]);
        let q = MeMockQuerier::new(MockQuerier::new(&[])).with_fixed_deposit(
            0,
            crate::testing::mock_fixed_deposit("me1alice", 2_000_000_000, 1_800_000_000),
        );
        let w = QuerierWrapper::<Empty>::new(&q);
        assert!(query_fixed_deposit(&w, "me1alice", 0).unwrap().is_some());
    }

    #[test]
    fn query_fixed_deposit_found_and_missing() {
        let q = MeMockQuerier::new(MockQuerier::new(&[])).with_fixed_deposit(
            7,
            crate::testing::mock_fixed_deposit("me1alice", 2_000_000_000, 1_800_000_000),
        );
        let w = QuerierWrapper::<Empty>::new(&q);
        let fd = query_fixed_deposit(&w, "me1alice", 7).unwrap().unwrap();
        assert_eq!(fd.end_seconds().unwrap(), 1_800_000_000);
        assert_eq!(query_fixed_deposit(&w, "me1alice", 8).unwrap(), None);
    }

    #[test]
    fn kyc_names_round_trip() {
        for n in 0..=4 {
            assert_eq!(kyc_level_number(kyc_level_name(n)), n);
        }
    }
}
