# Weft Lattice

通过逐次剪切改变两条实际生成臂，观察同一平面整数格及独立台的落孔。

## 启动与测试

在项目目录运行：

```bash
python3 -m http.server 8000
```

打开 `http://127.0.0.1:8000/index.html`。产品只使用原生 HTML、CSS、JavaScript 与浏览器 API，无需构建、安装生产依赖或业务后端。

```bash
node --test --test-reporter=tap
```

## 普通操作

选择 Wax 或 Pitch 后按 Mount frame。用 U + V、U − V、V + U、V − U 逐齿改变一条臂；查看 Current lattice 和 Shear journal。符合封装条件后 Seal current frame，在 Clear、Long、Covered、OffGrid 中选台，Set on bench 后逐次 Read next hole。Original plate PNG 是原长度片，Current lattice PNG 是当前格图。Save frame / Open frame 保存与恢复同一架的操作。

## 状态与读数

每次剪切只把一条臂加减另一条，保留另一条臂；有向行列式保持不变。地方孔先加当地原点再解两臂坐标，只有整数系数才属于该格；遮住的孔留待证。封装要求已改变原架且两定位方向朝前。

普通存档应通过页面打开，使源和实际操作经产品校验后恢复。预览、图像和已经发生的操作不同；继续操作时以当前实体状态为准。错误输入以页面状态信息反馈。
