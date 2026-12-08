# Weft Lattice：产品结构

## 基线

本文描述普通产品提交 `92ed3b3ca5e67b6b4205a7afec5f76b552626532` 的已有能力，入口为 `index.html`。

## 处理与状态

每次剪切只把一条臂加减另一条，保留另一条臂；有向行列式保持不变。地方孔先加当地原点再解两臂坐标，只有整数系数才属于该格；遮住的孔留待证。封装要求已改变原架且两定位方向朝前。

basis.mjs 中 shear、determinant、coordinate 是纯几何接口；jig.mjs 的 mount/apply 管实体身份、历史、封装和接台。receiving.mjs 逐孔取得当地实坐标并生成 verdict。format.mjs 负责档据与显示格式，app.mjs 绑定页面。

## 模块地图

| 模块 | 原产品责任 |
| --- | --- |
| `src/stock.mjs` | 实齿坐标及旧长度片 |
| `src/basis.mjs` | 整基实剪切与精确格证 |
| `src/measure.mjs` | 共实首双目标续拨 |
| `src/jig.mjs` | 实装运转与几何织格 |
| `src/receiving.mjs` | 地方双点整系与用途 |
| `src/format.mjs` | 原两臂和档据两窗 |
| `src/continuum.mjs` | 连续整杆扫域、圆障与工作域的确切有理几何及侵入证 |
| `src/ferry.mjs` | 双伸臂送件状态机、原子拒绝、真交锁拍与非劣续局规划 |
| `src/ferry-archive.mjs` | ferry 档独立结果声明与源档+控制序真实重放 |
| `src/intake.mjs` | 独立进件台工单待验、逐项实做、签收与冷开拒伪 |
| `src/ferry-view.mjs` | 两杆、圆障、货、口与被拒证的同一套 Canvas 实体绘制 |
| `src/ferry-ui.mjs` | 主页与 390 页共用的 ferry/进件控件绑定 |
| `src/standalone.mjs` | 独立 390px 冷开页入口，档外无普通台 |

## 维护检查

核心数值接口可在 Node 测试中单独调用；页面事件、Canvas 和下载在浏览器验证。修改状态契约时，连同普通存开及其重放检查一起复核。原有测试位于 `test/`，使用 `node --test`。不要以截图代替原始状态和真实操作历史。
