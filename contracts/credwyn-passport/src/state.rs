use cosmwasm_std::{Addr, Empty};
use credwyn_types::passport::PassportResponse;
use cw_storage_plus::{Item, Map};

pub const ADMIN: Item<Addr> = Item::new("admin");
/// Contracts allowed to write records (Credwyn pools, later partner apps).
pub const WRITERS: Map<&Addr, Empty> = Map::new("writers");
/// ME ID -> record. Counts only.
pub const PASSPORTS: Map<&str, PassportResponse> = Map::new("passports");
