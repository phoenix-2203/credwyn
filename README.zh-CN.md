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

### 逾期和未还的贷款

| 情况 | 需要支付 | 等级 | 记录 |
|---|---|---|---|
| **按时还款** | 贷款 + 2% 手续费 | 若贷款符合条件，升一级 | 按时印章 |
| **逾期还款**（过了到期时间、仍在 1 天宽限期内） | 贷款 + 2% 手续费 | 不变 | 逾期印章 |
| **宽限期后仍未还：** 任何人都可以标记为违约 | 不再收取额外费用 | 锁定：该 ME ID 的任何钱包都不能借款 | 违约印章，永久保留 |
| **违约后还清** | 贷款 + 2% 手续费，与按时还款相同 | 回到第 0 级 | "违约已还清"，违约记录仍然可见 |

目前没有罚金，也没有罚息：违约让借款人失去借款资格和良好记录，而不是多付钱。这样债务不会在对方困难时继续增长，但出借人的 MEC 被占用期间得不到补偿。有上限的逾期费已列入[主网计划](#应对计划)。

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
- **升级需要真实的贷款。** 只有金额不少于等级额度一半、并持有满资金池最短期限的贷款，才能让等级上升。立刻还清的小额贷款仍算按时，但等级不变。测试网上的最短期限是 1 小时，这只是为了测试和演示（[原因](#演示设置与主网的变化)）。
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
- **欺诈者可以快速升级后违约。** 按测试网设置，大约 3 小时、0.13 MEC 手续费就能升到 10 MEC 等级。ME ID 锁定让它每人只能做一次；让它变慢、变贵的计划见[下文](#主要风险快速升级后违约)。
- **储蓄加成是信号，不是抵押。** ME Hub 允许提前取出定期存款，所以加成很小、从第 1 级才开始，每次还款都会记录存款是否保留。
- **违约追回的资金归还款时仍在出借的人，** 而不只是违约时在出借的人。
- **没有自动标记违约。** 任何人都可以通过出借页面或脚本标记逾期贷款；测试网资金池没有定时任务。

## 为什么现在是这样，以及使用真实资金前的计划

Credwyn 是为两周黑客松做的测试网版本。部分设置是为了让测试者和评审在几小时内（而不是几周）看到完整的借贷周期。这些设置也正是使用真实资金前最需要修改的地方。

### 为什么 ME ID 最适合 Credwyn

信用记录只有在当事人无法丢弃它时才有价值。大多数链做不到：钱包没有成本，违约的人换一个新钱包就行。ME Network 可以：

- **一个经过验证的人，一个 ME ID。** 记录以 ME ID 为键，换钱包不会抹掉违约，良好的记录也会跟随你绑定的每个钱包。
- **合约可以自己核查。** 每次借款和还款时，资金池都会向 ME Hub 查询钱包的 ME ID 和 KYC 等级（stargate 查询），不需要信任任何预言机或链下服务器。
- **所有 ME 应用共享。** 任何 ME 应用都能用一次查询读取同一个 Passport，合作方演示已经这样做了。违约不会藏在某个应用的数据库里。
- **其他所需的部分 ME 都有：** 用于贷款和手续费的 MEC，以及合约可以读取的定期存款（用于储蓄加成）。

### 演示设置与主网的变化

**下面的测试网设置用于测试和演示，不用于真实资金。** 我们会保留这些设置直到黑客松结束，让测试者一天内就能升级。

| 设置 | 现在（测试网） | 原因 | 使用真实资金前 |
|---|---|---|---|
| 升一级所需时间 | 一笔贷款持有至少 **1 小时**（仅用于测试和演示） | 测试者和评审当天就能看到等级变化 | 每个等级至少停留**若干天** |
| 每升一级所需贷款数 | 1 | 同上 | 更高等级需要更多按时还款 |
| 等级额度 | 2、4、7、10 MEC | 水龙头的 MEC 就够用 | 根据真实还款数据设定 |
| 评审资金池 | 60 秒贷款，独立的 Passport | 评审几分钟内就能体验 | 主网不部署 |
| 储蓄加成 | 读取可以提前取出的 ME 定期存款 | 使用 ME 自己的储蓄产品 | 最高等级需要由 Credwyn **托管**、还清后才退还的存款 |
| 标记违约 | 任何人手动或用脚本 | 简单、无需许可 | 定时运行的守护程序 |
| 升级 | 团队可以迁移合约 | 黑客松期间发布修复 | 管理员转为多签或移除；先做外部审计 |

### 主要风险：快速升级后违约

按现在的设置，一个经过验证的人用 **3 笔贷款、大约 3 小时**、约 **0.13 MEC** 手续费（1、2、3.5 MEC 的贷款，各 2%）就能升到最高等级，然后借 10 MEC 不还。放贷机构把这称为 [bust-out（套现欺诈）](https://www.transunion.com/blog/how-to-prevent-bust-out-fraud)。目前的限制：

- **每人只能做一次。** 违约会锁定 ME ID，直到还清为止，在每个钱包、每个读取 Passport 的 ME 应用里都一样。每次尝试都需要一个新的经过验证的身份，所以系统的强度取决于 ME 的身份验证。
- **敞口小。** 每个 ME ID 最多 10 MEC，同时只能有一笔贷款。
- **升级需要真实贷款。** 升一级需要至少为额度一半、并持有最短时间的贷款；小额或立即还清的贷款不算。

这让攻击只能做一次，但成本并不高。下面的计划会让它变慢、变贵。

### 应对计划

这些措施参照消费金融机构的现有做法：

1. **每个等级的停留时间。** Afterpay 表示新用户额度从低开始，随按时还款和[使用时长](https://www.afterpay.com/en-US/help/218320803-Available-to-Spend)增长；M-Shwari 要求[使用 M-PESA 满六个月](https://thekenyatimes.com/business/how-to-increase-your-m-shwari-loan-limit-from-zero/)才能借第一笔。Credwyn 会加入每个等级的最少天数。最高等级要求 ME ID 的最短年龄也会有帮助，但 ME Hub 的 ME ID 查询目前不返回创建时间，需要 ME Network 先提供。
2. **更高等级需要更多记录。** 升到第 2、3 级需要不止一次按时还款。
3. **最高等级需要托管资金。** 像 Self 这样的信用建立贷款会[在还清前托管资金](https://www.nerdwallet.com/article/finance/self-lender-credit-builder-loans)。Credwyn 会在资金池中为最高等级托管存款，而不只是读取 ME 定期存款。
4. **敞口上限。** 单笔贷款占资金池比例的上限，以及刚升级后更低的上限。反欺诈团队也出于同样原因关注[额度增长有多快](https://www.sardine.ai/learn/bust-out)。
5. **损失准备金。** 从每笔手续费中留出一部分，在出借人份额受损之前先覆盖违约。
6. **有上限的逾期费。** 目前违约不产生额外费用。收取一笔较小且有硬性上限的逾期费（例如 Afterpay 的逾期费[最多为订单金额的 25%](https://afterpay.com/responsible-spending)），可以补偿出借人的等待，也可以充实损失准备金，同时不会让债务无限增长。

具体数值（每级天数、上限、准备金比例、逾期费）尚未确定：应由 `sim/` 中的模拟和真实还款数据决定，而不是凭猜测。对诚实的借款人，额度也应缓慢增长：一项[针对数字贷款机构的研究](https://cega.berkeley.edu/research/impact-of-credit-limit-changes-on-digital-loan-repayment)发现，提高信用额度降低了还款率。

### 未来方向

- **在 ME 应用中先用后付。** 商店或应用在共享的 Passport 上运营自己的资金池（见[商业模式](docs/submission/business-model.md)）。
- **每个 ME 应用的信任检查。** 储蓄互助会、市场和社区应用在信任某个 ME ID 之前读取它的等级，就像现在的合作方演示。
- **代理的信用。** 机器人和 AI 代理基于经过验证的人的记录借款，违约由所有者负责（已在测试网上线）。
- **超越单一放贷方的记录。** Passport 在 ME Hub 上，在一个资金池建立的良好记录在下一个资金池同样有效。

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

- **主网安全规则：** 等级停留时间、最高等级需要更多贷款、托管存款、敞口上限、损失准备金和有上限的逾期费（[计划](#应对计划)），然后做外部审计。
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
