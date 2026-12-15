<p><img src="docs/submission/brand/logo-light.png" alt="Credwyn" width="340"></p>

[English](README.md) · **简体中文**

![Live on ME Hub testnet](https://img.shields.io/badge/ME%20Hub-testnet%20live-12b3a3)
![Interface](https://img.shields.io/badge/interface-v1.3.0-0b1220)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
![Contract tests](https://img.shields.io/badge/contract%20tests-56%20passing-success)
![Judge check](https://img.shields.io/badge/judge%20check-30%2F30-success)

**记在你的 ME ID 上、任何 ME 应用都能读取的信用记录。**

Credwyn 是 ME Network 上的"信用积累贷款"（credit-builder）。和世界各地建立信用的方式一样：借一笔小额贷款，按时还款。每个人都从 2 MEC 起步，无需抵押；每按时还清一笔贷款，就升一级，额度依次提高到 4、7、10 MEC。记录保存在你的 ME ID 上，而不是钱包上，所以它跟着你走到每一个钱包、每一个 ME 应用；违约者也无法换个新钱包重新开始。出借人为资金池提供 MEC，赚取每位借款人支付的手续费；任何 ME 应用都可以在信任一个人之前查看他的 Passport（信用护照）。

- **演示视频：** [待补充]
- **在 ME 公共测试网上试用：** https://app.credwyn.104-251-218-80.sslip.io （[开始使用](https://app.credwyn.104-251-218-80.sslip.io/start/)：五个步骤，每一步都实时核对）
- **引导式演示，无需钱包（约 5 分钟）：** https://demo.credwyn.104-251-218-80.sslip.io/judge/
- **一条命令核对所有说法**（只读、无需钱包、约 10 秒）：`node scripts/seed/judge-check.mjs`
- **从链上直接读取的真实 Passport：** [Ada，第 2 级](https://app.credwyn.104-251-218-80.sslip.io/passport/?address=me1cjfcrwtm9t0clersckwkd7xsqqjak5tfxs5mev)
- **运行记录：** 每条规则都在测试网上实际执行过，每一步都附交易链接：[`deployments/runs/testnet-judge-20261210T215011Z.md`](deployments/runs/testnet-judge-20261210T215011Z.md)；代理信用额度：[`testnet-judge-20261214T234614Z.md`](deployments/runs/testnet-judge-20261214T234614Z.md)

为 **MetaEarth Hackathon 2026: HARBOR** 打造，赛道：**链上金融与交易**（On-chain finance and trading）。

![Credwyn 在测试网上的首页：Ada 的 Passport 翻开，她在链上的真实还款逐一盖章，等级升到 2](docs/submission/screens/hero.gif)

*公共测试网上的首页。Ada 的 Passport 翻开，从 ME Hub 读取的真实还款逐一盖章，等级随之上升。*

---

## 要解决的问题

- **没有历史，就没有信用。** 在 ME Network 上，每个人都有经过验证的身份，却没有人有信用历史。从未借过钱的人无法证明自己会还款，所以没人愿意借给他；需要信任某个人的 ME 应用也无从查起。
- **在链上，不良记录很容易逃掉。** 不还款的借款人换一个新钱包，就能从头再来。出借人分不清新用户和逃避违约的人。
- **所以链上借贷都要求抵押。** 你要锁定比借款更多的资产，这恰恰把最需要小额贷款的人挡在了门外。

在链下，银行和信用社用"信用积累贷款"来解决这个问题：一笔小额贷款，真正的目的是建立还款记录。ME Network 给每个人一个经过验证的身份，即 ME ID，所以 Credwyn 可以把记录保存在 ME ID 上，而不是钱包上，一次解决上面两个问题。谁付钱给谁、出借人承担什么风险、Credwyn 未来如何盈利：见[商业模式](docs/submission/business-model.md)（英文）。

## 工作原理

| 组成部分 | 作用 |
|---|---|
| **Passport**（`credwyn-passport`） | 信用记录，每个 ME ID 一份：借款次数、按时、逾期、违约、等级。任何人都可以读取；只有列为写入者的资金池才能修改，而且一次还款只能保持等级或升一级。 |
| **资金池**（`credwyn-pool`） | 出借人存入 MEC 换取份额。借款人在等级额度内借款，每次借款都会在 ME Hub 上查询钱包的 ME ID 和 KYC 等级。2% 的手续费留在池中，提高每一份额的价值。超过宽限期仍未还的贷款，任何人都可以标记为违约。 |
| **储蓄加成** | 从第 1 级起，若 ME 定期存款在到期日之后仍保持锁定，额度可增加该存款的四分之一，最多为等级额度的一半。Credwyn 只在 ME Hub 上读取这笔存款，从不持有它。 |
| **合作方演示**（`credwyn-partner-demo`） | 一个独立合约，代表任意 ME 应用：它读取 Passport，向第 1 级及以上、且没有未还违约的成员授予"可信成员"徽章。它只看到次数和等级，看不到金额。 |
| **评审专用组** | 另一套 Passport、资金池和合作方演示，贷款期限以分钟计而不是以天计，评审可以一次走完所有规则，而不影响主 Passport。 |
| **网页应用** | 借款、出借、Passport（可查询任意地址）、评审。同一个应用既连接测试网，也可作为引导式演示，在浏览器中按同样的规则模拟资金池。 |

## 一笔真实的贷款，逐步展示

2026 年 12 月 10 日在公共测试网的评审专用组上执行，借款人为 Bayo。每一步都是真实交易（[完整记录](deployments/runs/testnet-judge-20261210T215011Z.md)）。

1. **Bayo 从第 0 级起步，** 所以合作方应用拒绝了他（`PartnerLocked`）：[`156A9C25…`](https://beta-hub-1317.explorer-testnet.me/cosmos/tx/v1beta1/txs/156A9C25F51DA7752CB2A78867767E7F439E1B4E7AFC245F1744385A363B1E6B)
2. **他借了 1 MEC，** 即额度的一半，这是能让等级上升的最小金额：[`74FC9D43…`](https://beta-hub-1317.explorer-testnet.me/cosmos/tx/v1beta1/txs/74FC9D439F44A8BEB4A5D79506B047F1D4EB7085D9BC575B28F896045FF3D9EC)
3. **同一个 ME ID 的第二笔贷款被拒绝**（`OpenLoanOrDefault`）：[`1F6735BD…`](https://beta-hub-1317.explorer-testnet.me/cosmos/tx/v1beta1/txs/1F6735BDA721A39DE8063C7AE3542D1D5EBABD6049EC621B540292A906D2C3F4)
4. **他持有满最短期限后按时还款：** 等级 0 → 1（`tier_credit: true`）：[`1C14B429…`](https://beta-hub-1317.explorer-testnet.me/cosmos/tx/v1beta1/txs/1C14B4298CD7C46CF121B75E26F89CD628F2532EE7E2D7D2A8C224C33F374232)
5. **合作方应用读取他的 Passport，放他进入：** [`EECBB5BC…`](https://beta-hub-1317.explorer-testnet.me/cosmos/tx/v1beta1/txs/EECBB5BC6EE3DD4BDF6501BFCE87105641BF27BFF3E72855D285A8789A60A260)
6. **凭一笔 ME 定期存款，他在 4 MEC 的等级额度下借到 4.25 MEC：** [`8CEF38EE…`](https://beta-hub-1317.explorer-testnet.me/cosmos/tx/v1beta1/txs/8CEF38EE5116142F80EE1B0A8A9AB0E81353528AA545235F1F3A77E16AE237E6)

贷款未还时：过早标记违约会被拒绝（`NotDue`）；宽限期过后任何人都可以标记；同一个 ME ID 再借会被拒绝；全新的钱包也会被拒绝（`NoMeId`）；还清违约是唯一的回头路。全部内容都在[运行记录](deployments/runs/testnet-judge-20261210T215011Z.md)中。

## Credwyn 的不同之处

- **是护照，不是评分。** 没有隐藏的分数决定你能借多少。四个公开的等级、固定的规则，以及任何人都能读取的次数记录。
- **天生抵御假钱包。** 记录绑定在 ME ID 上。一个 ME ID 同时只能有一笔未还贷款；一次违约会封锁该 ME ID 的所有钱包；没有 ME ID 的新钱包会被拒绝。
- **升级需要真实的贷款。** 只有金额不少于等级额度一半、并持有满资金池最短期限的贷款，才能让等级上升。立刻还清的小额贷款仍算按时，但等级不变。
- **可随身携带的信用。** Passport 存在 ME Hub 上，以 ME ID 为键。任何 ME 应用，或代表它的智能体，都可以在提供信用之前查看借款人的 Passport；合作方演示合约已经在链上这样做了。
- **市场的两端。** 出借人赚取全部手续费，可随时取回自己的份额；借款人无需抵押。

## 对比

| | Credwyn | 抵押借贷 | 绑定钱包的评分 |
|---|---|---|---|
| 无需先锁定资产即可借款 | 是 | 否：抵押多于借款 | 取决于出借方 |
| 良好记录跟随你到新钱包 | 是，记在你的 ME ID 上 | 不保留记录 | 否，留在旧钱包 |
| 违约者能用新钱包重新开始 | 不能：没有 ME ID 就不能借 | 无关：由抵押品覆盖 | 能 |
| 其他应用能查看你的记录 | 能，一次链上查询 | 不能 | 有时 |

## 资金何时流动

| 时刻 | MEC 流向 | Passport 记录 |
|---|---|---|
| 出借人存入 | 出借人 → 资金池，换取份额 | 无 |
| 贷款开立 | 资金池 → 借款人 | 已开立贷款 |
| 贷款还清 | 借款人 → 资金池，本金 + 2% 手续费；手续费提高每份额价值 | 按时或逾期；若贷款计入则升级 |
| 贷款违约（宽限期后任何人可标记） | 无资金流动；从资金池中冲销 | 违约；该 ME ID 不能再借 |
| 违约被还清 | 借款人 → 资金池，本金 + 手续费 | 回头路：回到第 0 级，违约记录保留 |
| 出借人取回 | 资金池 → 出借人，份额价值 | 无 |

## 如何使用 ME

| ME 功能 | Credwyn 的用法 |
|---|---|
| **ME ID** | 每次借款和还款都会向 ME Hub 查询钱包属于哪个 ME ID（stargate 查询 `/metaearth.did.Query/Did`）。Passport 以该 ME ID 为键。 |
| **KYC 等级** | 只有 KYC 2 级（高级认证）的 ME ID 才能借款；1 级会以 `KycTooLow` 被拒绝。 |
| **定期存款** | 储蓄加成在链上读取借款人的 ME 定期存款（`metaearth.wstaking`）：金额、所有者和解锁日期。 |
| **MEC** | 借款、还款、手续费和出借人份额全部以 MEC 计价，在 ME Hub 上结算。 |
| **ME Hub CosmWasm** | 三个合约，针对 ME Hub 的 wasmd 0.43 / wasmvm 1.4 构建（Rust 1.81）。 |

## 已部署在 ME Hub 测试网

链 `mechain_400-1`，接口 v1.3.0。代码 ID：105（Passport）、106（资金池）、107（合作方演示）。所有地址见 [`deployments/testnet.json`](deployments/testnet.json)。

## 界面

页面上的所有数据都在加载时从 ME Hub 读取，正式站点没有示例数字。演示站点使用模拟资金池，并在实时信息条中注明。

- **导航下方的实时信息条：** 最新区块、资金池规模、每借出 1 MEC 的收益、贷款数量、逾期贷款和当前借出的 MEC。
- **Passport 是一本小册子。** 首页上，Ada 的 Passport 翻开，她的真实还款逐一盖章，等级和额度随之上升。下方的输入框可按 ME ID 或地址打开任何 Passport，无需钱包。
- **还款后盖章。** 还款完成后，Borrow 页面会翻开你的 Passport 并为这笔贷款盖章，升级时显示 "+1 tier"。
- **无需钱包即可试用。** 选择 Ada 下一笔贷款的结局（按时、逾期或未还），Passport、等级和额度曲线按合约规则变化。
- **页面上的证明：** 评审检查的输出、实时资金池和合约地址。
- **浅色与深色模式，** 支持手机与桌面；对选择减少动效的访客关闭动画。

| 首页（浅色） | 首页（深色） |
|---|---|
| ![首页](docs/submission/screens/landing.png) | ![深色模式首页](docs/submission/screens/landing-dark.png) |
| **Passport**（Ada，读自测试网） | **还款后**：盖章，等级上升 |
| ![Ada 的 Passport 页面](docs/submission/screens/passport.png) | ![还款后盖章](docs/submission/screens/repaid.png) |

## 已验证的内容

| 检查项 | 位置 | 结果 |
|---|---|---|
| 资金池 30 个测试、Passport 11 个、合作方演示 5 个，包括在修复前都会失败的攻击测试 | `cargo test --workspace` | 全部通过 |
| 每条规则都在公共测试网上执行过 | [运行记录](deployments/runs/testnet-judge-20261210T215011Z.md) | 16 笔交易，均已在链上核对 |
| 代理信用额度在公共测试网上执行过（v1.4.0，资金池原地升级到代码 181） | [运行记录](deployments/runs/testnet-judge-20261214T234614Z.md) | 8 笔交易：授权、代理借款、还款、撤销，以及 4 次按预期被拒绝；所有者等级 2 → 3 |
| 一条命令从链上重新核对：已部署 wasm 的哈希、运行记录中每笔交易（发送者、合约、结果）、示例 Passport 和资金池账目 | `node scripts/seed/judge-check.mjs` | 30 项检查全部通过 |
| 网页应用在浏览器中连接测试网：连接钱包、KYC 拒绝、出借与取回、借款与还款 | Playwright | 无页面错误 |

## 信任模型与局限

- **管理员无法动用资金。** 资金池管理员只能暂停新贷款、修改仅对新贷款生效的设置。暂停期间，还款、取回和标记违约照常可用。
- **黑客松期间团队可以升级合约代码。** 部署钱包是每个合约的 wasm 管理员，可以在相同地址把合约迁移到新代码；代理信用额度（v1.4.0）就是这样上线的，不会清空任何 Passport。在使用真实资金之前，wasm 管理员会转为多签或被移除。详见 [docs/contracts.md](docs/contracts.md)。
- **没有人能手动修改借款人的记录。** 只有列为写入者的资金池能写入 Passport，而且一次还款只能保持等级或升一级。

**坦诚的局限：**
- **未经外部审计，仅在测试网运行。** 做过两次内部安全审查，没有外部审计。只使用测试 MEC。
- **有耐心的欺诈者可以往上爬。** 等级随真实的按时贷款次数增长，有人可以爬到最高等级再违约。等级额度正是据此设得很小。
- **储蓄加成是信号，不是抵押。** ME Hub 允许提前取出定期存款，所以加成很小、从第 1 级才开始，每次还款都会记录存款是否保留。
- **违约追回的资金归还款时仍在出借的人，** 而不只是违约时在出借的人。
- **没有自动标记违约。** 任何人都可以通过出借页面或脚本标记逾期贷款；测试网资金池没有定时任务。

## 运行

```bash
# 合约：测试与构建（Rust 1.81，ME 链的 wasmvm 1.4 需要此版本）
cargo test --workspace
scripts/deploy/build.sh

# 应用的引导式演示（无需连接链）
cd app && npm ci && npm run dev

# 连接公共测试网的应用
cd app && NEXT_PUBLIC_CREDWYN_CLIENT=real NEXT_PUBLIC_CREDWYN_NETWORK=testnet npm run dev
```

## 路线图

- **每位出借人的收益：** 你的份额现在值多少，与你投入的相比。
- **闲置 MEC 的收益：** 把资金池暂未借出的 MEC 存入 ME 定期存款，让出借人在手续费之外再赚取 ME 的利息。
- **把追回的资金还给承担损失的出借人。**
- **更多读取 Passport 的应用：** ME Pass 入口，以及像合作方演示一样读取等级的其他 ME 应用。

## 团队

**Quabnix Labs**

| 成员 | 分工 |
|---|---|
| ph0enix（[@phoenix-2203](https://github.com/phoenix-2203)） | 产品：网页应用、客户端、模拟、演示故事、提交材料 |
| Investorquab（[@Investorquab](https://github.com/Investorquab)） | 链上：三个合约、接口、部署、运行记录、安全审查 |

## 许可证

[MIT](LICENSE)，© 2026 Quabnix Labs。
