//! C1 spike. Sends ME's accept-listed Stargate queries from inside a contract and returns exactly
//! what comes back, so we can see the encoding (JSON or protobuf) and field names.
use cosmwasm_schema::cw_serde;
use cosmwasm_std::{
    entry_point, to_json_binary, to_json_vec, Binary, ContractResult, Deps, DepsMut, Empty, Env,
    MessageInfo, QueryRequest, Response, StdResult, SystemResult,
};

#[cw_serde]
pub struct InstantiateMsg {}

#[cw_serde]
pub enum QueryMsg {
    /// `/metaearth.did.Query/Did` with `QueryDid { address }`.
    Did { address: String },
    /// `/metaearth.wstaking.Query/FixedDeposit` with `{ address, id }`.
    FixedDeposit { address: String, id: u64 },
}

#[cw_serde]
pub struct ProbeResponse {
    pub path: String,
    pub ok: bool,
    /// Raw bytes as returned to the contract.
    pub raw: Option<Binary>,
    /// The same bytes as UTF-8, if they are valid UTF-8 (JSON would be).
    pub raw_utf8: Option<String>,
    pub error: Option<String>,
}

#[entry_point]
pub fn instantiate(_: DepsMut, _: Env, _: MessageInfo, _: InstantiateMsg) -> StdResult<Response> {
    Ok(Response::new())
}

#[entry_point]
pub fn execute(_: DepsMut, _: Env, _: MessageInfo, _: Empty) -> StdResult<Response> {
    Ok(Response::new())
}

#[entry_point]
pub fn query(deps: Deps, _env: Env, msg: QueryMsg) -> StdResult<Binary> {
    let (path, data) = match msg {
        QueryMsg::Did { address } => ("/metaearth.did.Query/Did", proto_string(1, &address)),
        QueryMsg::FixedDeposit { address, id } => {
            let mut d = proto_string(1, &address);
            d.extend(proto_uint64(2, id));
            ("/metaearth.wstaking.Query/FixedDeposit", d)
        }
    };
    to_json_binary(&probe(deps, path, data)?)
}

fn probe(deps: Deps, path: &str, data: Vec<u8>) -> StdResult<ProbeResponse> {
    let req: QueryRequest<Empty> = QueryRequest::Stargate {
        path: path.to_string(),
        data: Binary(data),
    };
    let bin = to_json_vec(&req)?;
    let mut out = ProbeResponse {
        path: path.to_string(),
        ok: false,
        raw: None,
        raw_utf8: None,
        error: None,
    };
    match deps.querier.raw_query(&bin) {
        SystemResult::Ok(ContractResult::Ok(raw)) => {
            out.ok = true;
            out.raw_utf8 = String::from_utf8(raw.to_vec()).ok();
            out.raw = Some(raw);
        }
        SystemResult::Ok(ContractResult::Err(e)) => {
            out.error = Some(format!("contract error: {e}"))
        }
        SystemResult::Err(e) => out.error = Some(format!("system error: {e:?}")),
    }
    Ok(out)
}

fn varint(mut v: u64, out: &mut Vec<u8>) {
    while v >= 0x80 {
        out.push((v as u8) | 0x80);
        v >>= 7;
    }
    out.push(v as u8);
}

/// Protobuf length-delimited field (wire type 2).
fn proto_string(field: u32, s: &str) -> Vec<u8> {
    let mut out = Vec::new();
    varint(((field as u64) << 3) | 2, &mut out);
    varint(s.len() as u64, &mut out);
    out.extend_from_slice(s.as_bytes());
    out
}

/// Protobuf varint field (wire type 0).
fn proto_uint64(field: u32, v: u64) -> Vec<u8> {
    let mut out = Vec::new();
    varint((field as u64) << 3, &mut out);
    varint(v, &mut out);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn encodes_query_did() {
        // field 1, wire type 2, len 3, "me1"
        assert_eq!(proto_string(1, "me1"), vec![0x0a, 3, b'm', b'e', b'1']);
        assert_eq!(proto_uint64(2, 300), vec![0x10, 0xac, 0x02]);
    }
}
