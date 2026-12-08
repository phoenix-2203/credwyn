//! A querier that answers ME's Stargate queries the way the chain does (spike C1), and passes every
//! other query to cosmwasm's `MockQuerier`. Use it in unit tests: `mock_deps_with_dids(...)`.
use std::collections::HashMap;
use std::marker::PhantomData;

use cosmwasm_std::testing::{MockApi, MockQuerier, MockStorage};
use cosmwasm_std::{
    from_json, to_json_binary, Binary, Empty, OwnedDeps, Querier, QuerierResult, QueryRequest,
    SystemError, SystemResult,
};

use crate::{
    kyc_level_name, DidInfo, FixedDeposit, QueryDidResponse, QueryFixedDepositResponse,
    DID_QUERY_PATH, DID_STATUS_ACTIVE, FIXED_DEPOSIT_FOR_CONTRACTS_QUERY_PATH,
};

pub struct MeMockQuerier {
    pub base: MockQuerier,
    /// address -> DID info
    pub dids: HashMap<String, DidInfo>,
    /// fixed deposit id -> deposit
    pub fixed_deposits: HashMap<u64, FixedDeposit>,
    /// The one fixed-deposit path this mock chain lets contracts call (the testnet's by default);
    /// the other is refused the way wasmd refuses it.
    pub fixed_deposit_path: &'static str,
}

impl MeMockQuerier {
    pub fn new(base: MockQuerier) -> Self {
        Self {
            base,
            dids: HashMap::new(),
            fixed_deposits: HashMap::new(),
            fixed_deposit_path: FIXED_DEPOSIT_FOR_CONTRACTS_QUERY_PATH,
        }
    }

    /// Behave like a chain that allows only `path` for fixed deposits (e.g. the devnet's old path).
    pub fn with_fixed_deposit_path(mut self, path: &'static str) -> Self {
        self.fixed_deposit_path = path;
        self
    }

    pub fn with_did(mut self, info: DidInfo) -> Self {
        self.set_did(info);
        self
    }

    pub fn set_did(&mut self, info: DidInfo) {
        self.dids.insert(info.address.clone(), info);
    }

    pub fn with_fixed_deposit(mut self, id: u64, fd: FixedDeposit) -> Self {
        self.fixed_deposits.insert(id, fd);
        self
    }

    pub fn remove_did(&mut self, address: &str) {
        self.dids.remove(address);
    }

    fn did_query(&self, data: &[u8]) -> QuerierResult {
        SystemResult::Ok(answer_did_query(&self.dids, data).into())
    }
}

impl Querier for MeMockQuerier {
    fn raw_query(&self, bin_request: &[u8]) -> QuerierResult {
        let request: QueryRequest<Empty> = match from_json(bin_request) {
            Ok(r) => r,
            Err(e) => {
                return SystemResult::Err(SystemError::InvalidRequest {
                    error: e.to_string(),
                    request: bin_request.into(),
                })
            }
        };
        match &request {
            QueryRequest::Stargate { path, data } if path == DID_QUERY_PATH => self.did_query(data),
            QueryRequest::Stargate { path, data } if path == self.fixed_deposit_path => {
                SystemResult::Ok(answer_fixed_deposit_query(&self.fixed_deposits, data).into())
            }
            QueryRequest::Stargate { path, .. } => {
                SystemResult::Err(SystemError::UnsupportedRequest {
                    kind: format!("'{path}' path is not allowed from the contract"),
                })
            }
            _ => self.base.raw_query(bin_request),
        }
    }
}

/// Answers `/metaearth.did.Query/Did` like the chain (spike C1): proto-JSON on success,
/// `codespace: did, code: 111` when the address has no ME ID. Also used by cw-multi-test mocks.
pub fn answer_did_query(dids: &HashMap<String, DidInfo>, data: &[u8]) -> Result<Binary, String> {
    let address = decode_string_field_1(data).ok_or_else(|| "invalid request".to_string())?;
    match dids.get(&address) {
        Some(info) => Ok(to_json_binary(&QueryDidResponse { info: info.clone() }).unwrap()),
        None => Err("codespace: did, code: 111".to_string()),
    }
}

/// Answers the fixed-deposit query (either path) like the chain: by id only, ignoring the
/// address (spike C1-4); `codespace: staking, code: 1115` when there is no such deposit.
pub fn answer_fixed_deposit_query(
    deposits: &HashMap<u64, FixedDeposit>,
    data: &[u8],
) -> Result<Binary, String> {
    let id = decode_uint64_field_2(data).ok_or_else(|| "invalid request".to_string())?;
    match deposits.get(&id) {
        Some(fd) => Ok(to_json_binary(&QueryFixedDepositResponse {
            fixed_deposit: fd.clone(),
        })
        .unwrap()),
        None => Err("codespace: staking, code: 1115".to_string()),
    }
}

/// A umec fixed deposit owned by `account`, ending at unix second `end_time`.
pub fn mock_fixed_deposit(account: &str, principal_umec: u128, end_time: u64) -> FixedDeposit {
    FixedDeposit {
        account: account.to_string(),
        principal: cosmwasm_std::coin(principal_umec, "umec"),
        end_time: format_rfc3339(end_time),
    }
}

/// Unix seconds -> `YYYY-MM-DDTHH:MM:SSZ` (civil-from-days, Howard Hinnant).
pub fn format_rfc3339(secs: u64) -> String {
    let days = (secs / 86_400) as i64;
    let rem = secs % 86_400;
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = yoe + era * 400 + i64::from(m <= 2);
    format!(
        "{y:04}-{m:02}-{d:02}T{:02}:{:02}:{:02}Z",
        rem / 3600,
        rem % 3600 / 60,
        rem % 60
    )
}

/// An active ME ID at `kyc_level`.
pub fn mock_did(address: &str, did: &str, kyc_level: u8) -> DidInfo {
    DidInfo {
        did: did.to_string(),
        address: address.to_string(),
        pubkey: String::new(),
        status: DID_STATUS_ACTIVE.to_string(),
        region_id: String::new(),
        kyc_level: kyc_level_name(kyc_level).to_string(),
        sub_account: String::new(),
    }
}

pub fn mock_deps_with_dids(dids: &[DidInfo]) -> OwnedDeps<MockStorage, MockApi, MeMockQuerier> {
    let mut q = MeMockQuerier::new(MockQuerier::new(&[]));
    for d in dids {
        q.set_did(d.clone());
    }
    OwnedDeps {
        storage: MockStorage::default(),
        api: MockApi::default(),
        querier: q,
        custom_query_type: PhantomData,
    }
}

/// Reads protobuf field 1 (a string) from a request like `QueryDid { address }`.
fn decode_string_field_1(data: &[u8]) -> Option<String> {
    let (&tag, rest) = data.split_first()?;
    if tag != 0x0a {
        return None;
    }
    let mut len: usize = 0;
    let mut shift = 0;
    let mut i = 0;
    loop {
        let b = *rest.get(i)?;
        len |= ((b & 0x7f) as usize) << shift;
        i += 1;
        if b & 0x80 == 0 {
            break;
        }
        shift += 7;
    }
    let bytes = rest.get(i..i + len)?;
    String::from_utf8(bytes.to_vec()).ok()
}

/// Reads field 2 (a uint64 varint) from a request like `QueryGetFixedDepositRequest { address, id }`.
fn decode_uint64_field_2(data: &[u8]) -> Option<u64> {
    let mut i = 0;
    while i < data.len() {
        let tag = data[i];
        i += 1;
        let (value, used) = read_varint(&data[i..])?;
        i += used;
        match (tag >> 3, tag & 7) {
            (2, 0) => return Some(value),
            (_, 2) => i += value as usize,
            (_, 0) => {}
            _ => return None,
        }
    }
    None
}

fn read_varint(data: &[u8]) -> Option<(u64, usize)> {
    let mut v: u64 = 0;
    for (i, b) in data.iter().enumerate().take(10) {
        v |= u64::from(b & 0x7f) << (7 * i);
        if b & 0x80 == 0 {
            return Some((v, i + 1));
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn format_and_parse_round_trip() {
        for secs in [0, 1_709_164_800, 1_796_685_600, 4_102_444_800] {
            assert_eq!(
                crate::parse_rfc3339_seconds(&format_rfc3339(secs)).unwrap(),
                secs
            );
        }
    }

    #[test]
    fn fixed_deposit_query_works_on_both_chain_versions() {
        use crate::{query_fixed_deposit, FIXED_DEPOSIT_QUERY_PATH};
        use cosmwasm_std::QuerierWrapper;
        let fd = mock_fixed_deposit("me1alice", 2_000_000_000, 1_800_000_000);
        for path in [
            FIXED_DEPOSIT_FOR_CONTRACTS_QUERY_PATH,
            FIXED_DEPOSIT_QUERY_PATH,
        ] {
            let q = MeMockQuerier::new(MockQuerier::new(&[]))
                .with_fixed_deposit(0, fd.clone())
                .with_fixed_deposit_path(path);
            let w = QuerierWrapper::<Empty>::new(&q);
            assert_eq!(
                query_fixed_deposit(&w, "me1alice", 0).unwrap(),
                Some(fd.clone()),
                "{path}"
            );
            assert_eq!(
                query_fixed_deposit(&w, "me1alice", 1).unwrap(),
                None,
                "{path}"
            );
        }
    }

    #[test]
    fn fixed_deposit_query_fails_if_no_path_is_allowed() {
        let q = MeMockQuerier::new(MockQuerier::new(&[])).with_fixed_deposit_path("/nothing");
        let w = cosmwasm_std::QuerierWrapper::<Empty>::new(&q);
        let err = crate::query_fixed_deposit(&w, "me1alice", 0).unwrap_err();
        assert!(
            err.to_string()
                .contains("no fixed deposit query is allowed"),
            "{err}"
        );
    }

    #[test]
    fn decodes_fixed_deposit_request() {
        let mut data = crate::proto_string_field(1, "me1alice");
        data.extend(crate::proto_uint64_field(2, 300));
        assert_eq!(decode_uint64_field_2(&data), Some(300));
    }
}
