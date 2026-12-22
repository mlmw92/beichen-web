import { createApp } from 'vue'
import App from './App.vue'
import router from './router'
import './assets/style.css'

// Element Plus（深/浅双版：dark css-vars 只在 html.dark 下生效，
// html.dark 由 utils/theme.js 跟随主题开关）
import ElementPlus from 'element-plus'
import 'element-plus/dist/index.css'
import 'element-plus/theme-chalk/dark/css-vars.css'
// 打印层：必须排在 EP dark css-vars 之后，否则 --el-* 深色变量会盖回来
import './assets/print.css'
import zhCn from 'element-plus/es/locale/lang/zh-cn'
import { initTheme } from './utils/theme'

// 图标不再全量注册：全仓图标都是各文件本地 import（已逐文件核对，
// 无字符串动态图标名），全量注册只会把 300+ 图标打进主包。

// ECharts 不进主包：按需注册在 charts/echarts.js，由用到图表的页面 chunk 引入。

// 启动时还原主题（登录页也生效），默认深色；旧 a/b/c 自动迁移为 dark
initTheme()
// 表格密度（舒适 40px / 紧凑 34px），顶栏可切换
try {
  if (localStorage.getItem('beichen_density') === 'compact') {
    document.body.dataset.density = 'compact'
  }
} catch (e) { /* ignore */ }

const app = createApp(App)
app.use(router)
app.use(ElementPlus, { locale: zhCn })
app.mount('#app')
