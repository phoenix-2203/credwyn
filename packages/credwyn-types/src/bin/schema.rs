//! Writes `schema/<contract>.json` (cosmwasm-schema API files, the input for ts-codegen) and
//! `schema/deployment.json`. Run from the repo root: `cargo run -p credwyn-types --bin schema`.
use std::fs;
use std::path::Path;

use cosmwasm_schema::{generate_api, schema_for};
use credwyn_types::{deployment, partner_demo, passport, pool, INTERFACE_VERSION};

/// generate_api! needs a literal version; fail loudly if it drifts from the crate constant.
fn check_version(name: &str, version: &str) {
    assert_eq!(
        version, INTERFACE_VERSION,
        "{name}: schema version != INTERFACE_VERSION"
    );
}

fn write(dir: &Path, name: &str, json: String) {
    let path = dir.join(format!("{name}.json"));
    fs::write(&path, json + "\n").unwrap();
    println!("wrote {}", path.display());
}

fn main() {
    let dir = Path::new("schema");
    fs::create_dir_all(dir).unwrap();

    let passport = generate_api! {
        name: "credwyn-passport",
        version: "1.0.0", // keep equal to INTERFACE_VERSION (checked below)
        instantiate: passport::InstantiateMsg,
        execute: passport::ExecuteMsg,
        query: passport::QueryMsg,
    };
    check_version(&passport.contract_name, &passport.contract_version);
    write(
        dir,
        "credwyn-passport",
        passport.render().to_string().unwrap(),
    );

    let pool = generate_api! {
        name: "credwyn-pool",
        version: "1.0.0", // keep equal to INTERFACE_VERSION (checked below)
        instantiate: pool::InstantiateMsg,
        execute: pool::ExecuteMsg,
        query: pool::QueryMsg,
    };
    check_version(&pool.contract_name, &pool.contract_version);
    write(dir, "credwyn-pool", pool.render().to_string().unwrap());

    let partner = generate_api! {
        name: "credwyn-partner-demo",
        version: "1.0.0", // keep equal to INTERFACE_VERSION (checked below)
        instantiate: partner_demo::InstantiateMsg,
        execute: partner_demo::ExecuteMsg,
        query: partner_demo::QueryMsg,
    };
    check_version(&partner.contract_name, &partner.contract_version);
    write(
        dir,
        "credwyn-partner-demo",
        partner.render().to_string().unwrap(),
    );

    let deployment = schema_for!(deployment::Deployment);
    write(dir, "deployment", serde_json_pretty(&deployment));
}

fn serde_json_pretty<T: serde::Serialize>(v: &T) -> String {
    serde_json::to_string_pretty(v).unwrap()
}
