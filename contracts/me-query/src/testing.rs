//! A querier that answers ME's Stargate queries the way the chain does (spike C1), and passes every
//! other query to cosmwasm's `MockQuerier`. Use it in unit tests: `mock_deps_with_dids(...)`.
use std::collections::HashMap;
use std::marker::PhantomData;

use cosmwasm_std::testing::{MockApi, MockQuerier, MockStorage};
use cosmwasm_std::{
    from_json, to_json_binary, Binary, Empty, OwnedDeps, Querier, QuerierResult, QueryRequest,
    SystemError, SystemResult,
};

use crate::{kyc_level_name, DidInfo, QueryDidResponse, DID_QUERY_PATH, DID_STATUS_ACTIVE};

pub struct MeMockQuerier {
    pub base: MockQuerier,
    /// address -> DID info
    pub dids: HashMap<String, DidInfo>,
}

impl MeMockQuerier {
    pub fn new(base: MockQuerier) -> Self {
        Self {
            base,
            dids: HashMap::new(),
        }
    }

    pub fn with_did(mut self, info: DidInfo) -> Self {
        self.set_did(info);
        self
    }

    pub fn set_did(&mut self, info: DidInfo) {
        self.dids.insert(info.address.clone(), info);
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
