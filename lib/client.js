// dsh-memory client —— 「星云记忆」3D 星图（自动主题聚类 + 星尘 + 渐进点亮 + 点击飞入）
// 数据走 host /dsh-memory/api（与 nebula 工具同源）。纯 Canvas，无外部依赖。
window.__ModuleLoader__.load({
  id: 'dsh-memory',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useState, useEffect, useRef, useMemo, useCallback } = React

    const API = '/dsh-memory/api'
    const fetchJson = (path, init) => fetch(API + path, {
      headers: { 'content-type': 'application/json' }, ...init,
    }).then((r) => r.json())

    // 主题词典：按实际 817 条事实的高频词设计；每颗无标签事实按命中数归入得分最高的主题
    const TOPICS = [
      { name: '插件开发', color: '#a78bfa', glow: '167,139,250', kw: ['插件', 'plugin', 'inject', '注入', 'client', 'ui', 'slot', 'skill', '技能', 'bundle', 'patch', 'loader'] },
      { name: '工具与Schema', color: '#38bdf8', glow: '56,189,248', kw: ['工具', 'schema', 'parameters', 'type', 'registry', '注册', '调用'] },
      { name: '上下文与会话', color: '#34d399', glow: '52,211,153', kw: ['上下文', '会话', '交接', 'context', '轮次', 'compact', '压缩', 'session'] },
      { name: '模型与积分', color: '#fbbf24', glow: '251,191,36', kw: ['模型', '积分', '渠道', '免费', '付费', '调度', 'scheduler', 'minimax', '额度', 'llm'] },
      { name: '记忆与Obsidian', color: '#f472b6', glow: '244,114,182', kw: ['记忆', 'obsidian', '镜像', 'facts', '台账', 'memory', 'nebula', 'selfmem', '复盘'] },
      { name: '文件与路径', color: '#22d3ee', glow: '34,211,238', kw: ['文件', '路径', '目录', '配置', 'profile', 'junction', '符号链接', 'link', '磁盘', 'agents.md'] },
      { name: '评审与验证', color: '#fb923c', glow: '251,146,60', kw: ['评审', '验证', '测试', '自检', 'bug', '修复', '错误', 'maxtokens', '解析', 'parse', 'review'] },
      { name: '流式与超时', color: '#818cf8', glow: '129,140,248', kw: ['流', 'stream', '超时', 'timer', 'unref', 'waterfall', 'token', 'steer', '投递'] },
    ]
    function classify(text) {
      const t = String(text || '').toLowerCase()
      let best = -1, score = 0
      for (let i = 0; i < TOPICS.length; i++) {
        let s = 0
        for (const k of TOPICS[i].kw) if (t.includes(k)) s++
        if (s > score) { score = s; best = i }
      }
      return score > 0 ? best : TOPICS.length // 兜底 = 杂项
    }
    function hashCode(s) { let x = 2166136261; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619) } return x >>> 0 }
    function rng(seed) { return function () { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 } }

    // 构图：事实 / 标签 / 来源 / 自动主题 四类枢纽 + 连线 + 邻接表
    function buildGraph(items) {
      const rnd = rng(20261211)
      const nodes = [], edges = [], byId = new Map()
      const tagSeen = {}, srcSeen = {}, topicCount = {}
      const tagNames = [], srcNames = []
      for (const it of items) {
        for (const t of (it.tags || [])) if (!tagSeen[t]) { tagSeen[t] = 1; tagNames.push(t) }
        if (it.source && !srcSeen[it.source]) { srcSeen[it.source] = 1; srcNames.push(it.source) }
      }
      const HUBS = []
      // 真实标签枢纽
      tagNames.forEach((t, i) => {
        const a = (i / Math.max(1, tagNames.length)) * Math.PI * 2
        const rad = 168
        HUBS.push({ id: 'tag:' + t, type: 'tag', label: t, x: Math.cos(a) * rad, y: Math.sin(a * 1.5) * 70, z: Math.sin(a) * rad, color: '232,121,249', core: '#f0abfc', count: 0 })
      })
      // 自动主题枢纽（球面均匀分布）
      TOPICS.forEach((tp, i) => {
        const a = (i / TOPICS.length) * Math.PI * 2 + 0.3
        const rad = 210
        HUBS.push({ id: 'topic:' + i, type: 'topic', label: tp.name, topicIdx: i, x: Math.cos(a) * rad, y: Math.sin(a * 1.3) * 95, z: Math.sin(a) * rad, color: tp.glow, core: tp.color, count: 0 })
      })
      // 杂项枢纽
      HUBS.push({ id: 'topic:' + TOPICS.length, type: 'topic', label: '其他星尘', topicIdx: TOPICS.length, x: 0, y: -130, z: 0, color: '148,163,184', core: '#cbd5e1', count: 0 })
      // 来源枢纽（内层）
      srcNames.forEach((s, i) => {
        const a = (i / Math.max(1, srcNames.length)) * Math.PI * 2 + 0.5
        HUBS.push({ id: 'src:' + s, type: 'source', label: s, x: Math.cos(a) * 88, y: Math.sin(a * 2) * 55, z: Math.sin(a) * 88, color: '34,211,238', core: '#a5f3fc', count: 0 })
      })
      for (const hub of HUBS) { hub.r = hub.type === 'tag' ? 7 : hub.type === 'topic' ? 8 : 5; hub.neighbors = []; nodes.push(hub); byId.set(hub.id, hub) }
      const hubById = new Map(HUBS.map((x) => [x.id, x]))

      const factNodes = []
      for (const it of items) {
        const tags = it.tags || []
        const Ti = classify(it.text)
        const topicId = 'topic:' + Ti
        // 主锚点：真实标签 > 自动主题
        const anchorId = tags.length ? 'tag:' + tags[0] : topicId
        const anchor = hubById.get(anchorId) || hubById.get(topicId)
        for (const t of tags) { const n = hubById.get('tag:' + t); if (n) n.count++ }
        if (it.source) { const n = hubById.get('src:' + it.source); if (n) n.count++ }
        const topicHub = hubById.get(topicId); if (topicHub) topicHub.count++
        const spread = tags.length ? 66 : 96
        const theta = rnd() * Math.PI * 2, phi = Math.acos(2 * rnd() - 1), rr = Math.cbrt(rnd()) * spread
        const tp = TOPICS[Ti] || { color: '#cbd5e1', glow: '148,163,184' }
        const n = {
          id: 'f:' + it.id, type: 'fact', label: it.text, data: it, tags,
          x: anchor.x + rr * Math.sin(phi) * Math.cos(theta),
          y: anchor.y + rr * Math.cos(phi),
          z: anchor.z + rr * Math.sin(phi) * Math.sin(theta),
          r: 1.5 + Math.min(2.2, Math.log2((it.id || 1) + 1) / 5.2),
          color: tp.color, glowColor: tp.glow, neighbors: [], topicIdx: Ti,
        }
        nodes.push(n); byId.set(n.id, n); factNodes.push(n)
        for (const t of tags) edges.push({ a: n.id, b: 'tag:' + t, kind: 'tag' })
        edges.push({ a: n.id, b: topicId, kind: 'topic' })
        if (it.source) edges.push({ a: n.id, b: 'src:' + it.source, kind: 'source' })
        const wiki = String(it.text || '').match(/\[\[([^\]]+)\]\]/g) || []
        for (const w of wiki) { const key = w.slice(2, -2).trim(); if (key) edges.push({ a: n.id, b: 'wiki:' + key, kind: 'wiki', label: key }) }
      }
      // 同簇事实互连（丝状网络）
      const groups = {}
      for (const n of factNodes) {
        const key = n.tags.length ? 't:' + n.tags[0] : 'topic:' + n.topicIdx
        ;(groups[key] = groups[key] || []).push(n)
      }
      for (const arr of Object.values(groups)) {
        const step = Math.max(1, Math.floor(arr.length / 140))
        for (let i = 0; i < arr.length; i++) for (let k = 1; k <= 2; k++) {
          const b = arr[(i + k * step) % arr.length]
          if (b && b !== arr[i]) edges.push({ a: arr[i].id, b: b.id, kind: 'kin' })
        }
      }
      // 枢纽骨架：主题之间成环 + 主题连中心
      for (let i = 0; i < HUBS.length; i++) {
        const a = HUBS[i]
        if (a.type === 'topic') edges.push({ a: a.id, b: 'src:' + srcNames[0], kind: 'skeleton' })
        if (a.type === 'tag') edges.push({ a: a.id, b: 'topic:0', kind: 'skeleton' })
      }
      // 邻接表
      const valid = []
      for (const l of edges) {
        const na = byId.get(l.a), nb = byId.get(l.b)
        if (!na || !nb) continue
        na.neighbors.push(nb.id); nb.neighbors.push(na.id)
        valid.push({ ...l, na, nb })
      }
      return { nodes, edges: valid, hubs: HUBS, topics: TOPICS }
    }

    // 3D 画布：星尘 + 渐进点亮 + 自转 + 拖拽 + 缩放 + 点击平滑飞入 + 关联高亮
    function NebulaCanvas({ graph, focus, picked, onPick }) {
      const ref = useRef(null), tipRef = useRef(null)
      const stRef = useRef({
        yaw: 0.4, pitch: -0.18, zoom: 1, pz: 780,
        hover: null, drag: null, raf: 0, autoSpin: true,
        born: 0, fly: null, dust: null,
      })
      const propsRef = useRef({ graph, focus, picked })
      propsRef.current = { graph, focus, picked }
      useEffect(() => {
        const canvas = ref.current
        if (!canvas || !graph || !graph.nodes.length) return
        const ctx = canvas.getContext('2d')
        const st = stRef.current
        let alive = true
        st.born = Date.now()
        // 星尘粒子（固定随机场）
        if (!st.dust) {
          const dr = rng(777)
          st.dust = Array.from({ length: 140 }, () => ({ x: dr(), y: dr(), z: dr() * 0.6 + 0.2, r: dr() * 1.2 + 0.3, a: dr() * 0.5 + 0.1, ph: dr() * 6.28 }))
        }
        function resize() {
          const dpr = window.devicePixelRatio || 1
          const w = canvas.clientWidth || 700, hh = canvas.clientHeight || 500
          canvas.width = Math.round(w * dpr); canvas.height = Math.round(hh * dpr)
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
        }
        resize()
        window.addEventListener('resize', resize)
        const Pcache = new Map()
        function project(n, w, hh) {
          const cy = Math.cos(st.yaw), sy = Math.sin(st.yaw), cp = Math.cos(st.pitch), sp = Math.sin(st.pitch)
          const x1 = n.x * cy - n.z * sy, z1 = n.x * sy + n.z * cy
          const y2 = n.y * cp - z1 * sp, z2 = n.y * sp + z1 * cp
          const scale = (st.pz * st.zoom) / Math.max(60, st.pz - z2)
          return { x: w / 2 + x1 * scale, y: hh / 2 + y2 * scale, z: z2, s: scale }
        }
        const highlightSet = (root) => {
          if (!root) return null
          const set = new Set([root.id])
          for (const nid of (root.neighbors || [])) set.add(nid)
          return set
        }
        // 平滑飞入：把目标节点转到视角正面并放大
        function startFly(target) {
          if (!target) return
          const r = Math.hypot(target.x, target.z) || 1
          const wantYaw = Math.atan2(target.z, target.x) - Math.PI / 2
          const wantPitch = Math.max(-1.1, Math.min(1.1, -Math.atan2(target.y, r)))
          let dy = wantYaw - st.yaw
          while (dy > Math.PI) dy -= Math.PI * 2
          while (dy < -Math.PI) dy += Math.PI * 2
          st.fly = { fromYaw: st.yaw, toYaw: st.yaw + dy, fromPitch: st.pitch, toPitch: wantPitch, fromZoom: st.zoom, toZoom: Math.max(1.35, Math.min(2.1, st.zoom * 1.35)), t: 0 }
          st.autoSpin = false
        }
        function draw() {
          if (!alive) return
          const { graph: g, focus: fc, picked: pk } = propsRef.current
          const w = canvas.clientWidth || 700, hh = canvas.clientHeight || 500
          ctx.clearRect(0, 0, w, hh)
          // 深空背景
          const bg = ctx.createRadialGradient(w / 2, hh / 2, 10, w / 2, hh / 2, Math.max(w, hh) * 0.82)
          bg.addColorStop(0, 'rgba(28,16,68,0.97)')
          bg.addColorStop(0.42, 'rgba(10,11,32,0.98)')
          bg.addColorStop(1, 'rgba(2,3,10,1)')
          ctx.fillStyle = bg; ctx.fillRect(0, 0, w, hh)
          // 星尘漂移
          const now = Date.now()
          for (const d of st.dust) {
            const dx = ((d.x * w + now * 0.003 * d.z) % (w + 20)) - 10
            const dy = (d.y * hh + Math.sin(now / 2600 + d.ph) * 6)
            ctx.fillStyle = 'rgba(180,200,255,' + (d.a * 0.5) + ')'
            ctx.beginPath(); ctx.arc(dx, dy, d.r, 0, Math.PI * 2); ctx.fill()
          }
          // 飞入动画缓动
          if (st.fly) {
            const f = st.fly
            f.t = Math.min(1, f.t + 0.045)
            const e = 1 - Math.pow(1 - f.t, 3)
            st.yaw = f.fromYaw + (f.toYaw - f.fromYaw) * e
            st.pitch = f.fromPitch + (f.toPitch - f.fromPitch) * e
            st.zoom = f.fromZoom + (f.toZoom - f.fromZoom) * e
            if (f.t >= 1) { st.fly = null; setTimeout(() => { st.autoSpin = true }, 1800) }
          } else if (st.autoSpin && !st.drag) st.yaw += 0.0018
          // 投影缓存
          Pcache.clear()
          for (const n of g.nodes) Pcache.set(n.id, project(n, w, hh))
          const root = st.hover || pk
          const hl = highlightSet(root)
          // 渐进点亮：加载后 1.4s 内按索引依次出现
          const reveal = Math.min(1, (now - st.born) / 1400)
          // 连线
          const sortedEdges = g.edges.slice().sort((a, b) =>
            ((Pcache.get(a.na.id).z + Pcache.get(a.nb.id).z) - (Pcache.get(b.na.id).z + Pcache.get(b.nb.id).z)))
          for (const e of sortedEdges) {
            const pa = Pcache.get(e.na.id), pb = Pcache.get(e.nb.id)
            let alpha = e.kind === 'skeleton' ? 0.14 : e.kind === 'topic' ? 0.1 : e.kind === 'tag' ? 0.12 : e.kind === 'wiki' ? 0.2 : 0.04
            if (fc) {
              const hit = (e.na.tags || []).includes(fc) || (e.nb.tags || []).includes(fc) || e.na.id === 'tag:' + fc || e.nb.id === 'topic:' + fc
              alpha = hit ? 0.4 : 0.01
            }
            if (hl && (hl.has(e.na.id) || hl.has(e.nb.id))) alpha = 0.9
            if (alpha < 0.008) continue
            const col = e.kind === 'skeleton' || e.kind === 'tag' ? '192,132,252' : e.kind === 'wiki' ? '251,191,36' : e.kind === 'topic' ? (e.na.color || '96,165,250') : '96,165,250'
            ctx.strokeStyle = 'rgba(' + col + ',' + alpha + ')'
            ctx.lineWidth = (hl && (hl.has(e.na.id) || hl.has(e.nb.id))) ? 1.2 : 0.5
            ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y); ctx.stroke()
          }
          // 节点（远→近）
          const sorted = g.nodes.slice().sort((a, b) => Pcache.get(a.id).z - Pcache.get(b.id).z)
          let visibleIdx = 0
          for (const n of sorted) {
            const p = Pcache.get(n.id)
            // 渐进：事实星按索引点亮
            if (n.type === 'fact' && (visibleIdx++ / Math.max(1, g.nodes.length)) > reveal) continue
            if (p.x < -80 || p.x > w + 80 || p.y < -80 || p.y > hh + 80) continue
            const depth = (p.z + 240) / 480
            let alpha = Math.max(0.22, Math.min(1, 0.3 + depth * 0.85))
            if (fc && n.type === 'fact' && !(n.tags || []).includes(fc)) alpha *= 0.12
            if (hl && !hl.has(n.id)) alpha *= 0.3
            const pulse = 1 + 0.1 * Math.sin(now / 780 + n.x * 0.05)
            const r = Math.max(0.7, n.r * p.s * 0.02 * pulse)
            const glow = n.glowColor || n.color || '96,165,250'
            const gr = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * (n.type === 'fact' ? 4 : 6))
            gr.addColorStop(0, 'rgba(' + glow + ',' + (0.9 * alpha) + ')')
            gr.addColorStop(0.28, 'rgba(' + glow + ',' + (0.32 * alpha) + ')')
            gr.addColorStop(1, 'rgba(' + glow + ',0)')
            ctx.fillStyle = gr
            ctx.beginPath(); ctx.arc(p.x, p.y, r * (n.type === 'fact' ? 4 : 6), 0, Math.PI * 2); ctx.fill()
            if (n.type === 'fact') {
              ctx.fillStyle = 'rgba(255,255,255,' + (0.72 * alpha) + ')'
              ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(0.6, r * 0.5), 0, Math.PI * 2); ctx.fill()
            } else {
              ctx.fillStyle = 'rgba(245,240,255,' + alpha + ')'
              ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1.4, r), 0, Math.PI * 2); ctx.fill()
              if (r > 2.3) {
                ctx.fillStyle = 'rgba(235,225,255,' + (0.85 * alpha) + ')'
                ctx.font = '600 10px system-ui, sans-serif'
                ctx.fillText(n.label + (n.count ? ' ·' + n.count : ''), p.x + r + 5, p.y + 3)
              }
            }
            if (pk && n.id === pk.id) {
              ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 1.2
              ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(8, r * 3), 0, Math.PI * 2); ctx.stroke()
            }
          }
          st.raf = requestAnimationFrame(draw)
        }
        draw()
        // 命中测试
        const nearest = (ev) => {
          const rect = canvas.getBoundingClientRect()
          const mx = ev.clientX - rect.left, my = ev.clientY - rect.top
          let best = null, bd = 1e9
          for (const [id, p] of Pcache) {
            const d = Math.hypot(p.x - mx, p.y - my)
            if (d < bd) { bd = d; best = graph.nodes.find((n) => n.id === id) }
          }
          return bd < 16 ? best : null
        }
        const onMove = (ev) => {
          if (st.drag) {
            st.yaw += (ev.clientX - st.drag.x) * 0.006
            st.pitch = Math.max(-1.3, Math.min(1.3, st.pitch + (ev.clientY - st.drag.y) * 0.006))
            st.drag = { x: ev.clientX, y: ev.clientY }
            return
          }
          const n = nearest(ev); st.hover = n
          canvas.style.cursor = n ? 'pointer' : 'grab'
          if (tipRef.current) tipRef.current.textContent = n
            ? (n.type === 'fact' ? String(n.label).slice(0, 92) : (n.label || n.id) + ' · ' + (n.count || 0) + ' 条关联')
            : '拖动旋转 · 滚轮缩放 · 点击飞入 · 双击复位'
        }
        const onDown = (ev) => {
          const n = nearest(ev)
          if (n) { if (onPick) onPick(n); startFly(n) }
          st.drag = { x: ev.clientX, y: ev.clientY }
          canvas.style.cursor = 'grabbing'
        }
        const onUp = () => { st.drag = null; canvas.style.cursor = st.hover ? 'pointer' : 'grab' }
        const onWheel = (ev) => { ev.preventDefault(); st.zoom = Math.max(0.35, Math.min(3.2, st.zoom * (ev.deltaY > 0 ? 0.92 : 1.08))) }
        const onDbl = () => { st.fly = null; st.zoom = 1; st.yaw = 0.4; st.pitch = -0.18; st.autoSpin = true }
        canvas.addEventListener('mousemove', onMove)
        canvas.addEventListener('mousedown', onDown)
        canvas.addEventListener('dblclick', onDbl)
        window.addEventListener('mouseup', onUp)
        canvas.addEventListener('wheel', onWheel, { passive: false })
        return () => {
          alive = false; cancelAnimationFrame(st.raf)
          window.removeEventListener('resize', resize)
          canvas.removeEventListener('mousemove', onMove)
          canvas.removeEventListener('mousedown', onDown)
          canvas.removeEventListener('dblclick', onDbl)
          window.removeEventListener('mouseup', onUp)
          canvas.removeEventListener('wheel', onWheel)
        }
      }, [graph])
      return h('div', { style: { position: 'relative', width: '100%' } },
        h('canvas', { ref, style: { width: '100%', height: '520px', display: 'block', borderRadius: '10px', cursor: 'grab', border: '1px solid var(--theme-border,#2a2a44)' } }),
        h('div', { ref: tipRef, style: { position: 'absolute', top: 8, left: 12, right: 12, fontSize: 11, color: 'var(--theme-text-secondary,#93c5fd)', pointerEvents: 'none', textShadow: '0 1px 4px #000' } }, '正在点亮星图…'),
      )
    }

    function NebulaPanel() {
      const [items, setItems] = useState([])
      const [stats, setStats] = useState(null)
      const [focus, setFocus] = useState(null)
      const [picked, setPicked] = useState(null)
      const [query, setQuery] = useState('')
      const [results, setResults] = useState(null)
      const [text, setText] = useState('')
      const [source, setSource] = useState('手动记入')
      const [tags, setTags] = useState('')
      const [msg, setMsg] = useState(null)
      const [loading, setLoading] = useState(true)
      const [showTools, setShowTools] = useState(false)

      const load = useCallback(() => {
        setLoading(true)
        Promise.all([fetchJson('/list?n=3000'), fetchJson('/stats')])
          .then(([l, s]) => { setItems(l.items || []); setStats(s) })
          .catch((e) => setMsg({ ok: false, text: '加载失败：' + e.message }))
          .finally(() => setLoading(false))
      }, [])
      useEffect(() => { load() }, [load])
      const graph = useMemo(() => buildGraph(items), [items])

      const doSearch = () => {
        if (!query.trim()) return
        fetchJson('/search?query=' + encodeURIComponent(query.trim()) + '&n=20')
          .then((r) => setResults(r)).catch((e) => setMsg({ ok: false, text: String(e) }))
      }
      const doAdd = () => {
        if (!text.trim() || !source.trim()) { setMsg({ ok: false, text: '事实内容和来源都要填' }); return }
        fetchJson('/add', { method: 'POST', body: JSON.stringify({ text: text.trim(), source: source.trim(), tags }) })
          .then((r) => { setMsg({ ok: r.ok, text: r.ok ? '已记入（#' + r.id + '）' : (r.error || '失败') }); if (r.ok) { setText(''); load() } })
          .catch((e) => setMsg({ ok: false, text: String(e) }))
      }
      const doMirror = () => fetchJson('/mirror').then((r) => setMsg({ ok: r.ok, text: r.ok ? '已镜像 ' + r.total + ' 条 → ' + r.tagFiles + ' 个标签文件' : (r.error || '失败') })).catch((e) => setMsg({ ok: false, text: String(e) }))
      const openObsidian = () => {
        fetchJson('/vaults').then((r) => {
          const v = (r.vaults || [])[0]
          if (v) window.open('obsidian://open?vault=' + encodeURIComponent(v.name || v), '_blank')
          else setMsg({ ok: false, text: '没有配置 Obsidian 库，先用「镜像到 Obsidian」生成' })
        }).catch(() => setMsg({ ok: false, text: '读取 Obsidian 库失败' }))
      }

      const tagRows = (stats && stats.tags) || []
      const norm = (t) => Array.isArray(t) ? { name: t[0], count: t[1] } : { name: t.tag, count: t.count }
      const topicFocus = typeof focus === 'number' || (typeof focus === 'string' && focus.startsWith('topic:'))
      return h('div', { style: css.root },
        h('div', { style: css.head },
          h('div', null,
            h('div', { style: css.h }, '✦ 星云记忆 · 星图'),
            h('div', { style: css.sub }, loading ? '正在点亮星图…' : (stats
              ? stats.total + ' 颗事实星 · ' + graph.hubs.length + ' 个引力枢纽 · ' + graph.edges.length + ' 条引力线'
              : '知识星图')),
          ),
          h('button', { style: css.miniBtn, onClick: load }, '↻ 刷新'),
        ),
        h('div', { style: css.sectionTitle }, '自动主题星团'),
        h('div', { style: css.chips },
          h('span', { style: { ...css.chip, cursor: 'pointer', borderColor: focus == null ? '#c084fc' : undefined, opacity: focus == null ? 1 : 0.55 }, onClick: () => setFocus(null) }, '✦ 全部'),
          ...graph.topics.map((tp, i) => {
            const hub = graph.hubs.find((x) => x.id === 'topic:' + i)
            return h('span', { key: i, style: { ...css.chip, cursor: 'pointer', color: tp.color, borderColor: focus === i ? tp.color : undefined, opacity: focus != null && focus !== i ? 0.4 : 1 }, onClick: () => setFocus(focus === i ? null : i) }, '✧ ' + tp.name + (hub ? ' · ' + hub.count : ''))
          }),
        ),
        tagRows.length > 0 && h('div', null,
          h('div', { style: css.sectionTitle }, '手动标签'),
          h('div', { style: css.chips },
            ...tagRows.slice(0, 30).map((row) => {
              const t = norm(row)
              const key = 'tag:' + t.name
              return h('span', { key: t.name, style: { ...css.chip, cursor: 'pointer', borderColor: focus === t.name ? '#f0abfc' : undefined, opacity: focus && focus !== t.name ? 0.4 : 1 }, onClick: () => setFocus(focus === t.name ? null : t.name) }, '# ' + t.name + ' · ' + t.count)
            }),
          ),
        ),
        h(NebulaCanvas, { graph, focus, picked, onPick: (n) => setPicked(n) }),
        picked && h('div', { style: css.detail },
          h('div', { style: css.detailHead },
            h('span', { style: css.kindBadge }, picked.type === 'fact' ? '事实星' : picked.type === 'topic' ? '主题星团' : picked.type === 'tag' ? '手动标签枢纽' : '来源枢纽'),
            h('span', { style: css.meta }, '关联 ' + (picked.neighbors || []).length + ' 个节点'),
          ),
          h('div', { style: css.detailText }, picked.type === 'fact' ? picked.label : (picked.label || picked.id)),
          picked.data && h('div', { style: css.meta }, '来源：' + (picked.data.source || '—') + (picked.data.ts ? ' · ' + String(picked.data.ts).slice(0, 10) : '') + ((picked.tags || []).length ? ' · ' + picked.tags.map((x) => '#' + x).join(' ') : '')),
        ),
        h('div', { style: css.toolHead },
          h('span', { style: { cursor: 'pointer', color: 'var(--theme-text-secondary,#93c5fd)', fontSize: 12 }, onClick: () => setShowTools(!showTools) }, (showTools ? '▾' : '▸') + ' 检索 / 记一条 / Obsidian'),
        ),
        showTools && h('div', { style: css.tools },
          h('div', { style: css.row },
            h('input', { style: css.input, placeholder: '检索关键词', value: query, onChange: (e) => setQuery(e.target.value) }),
            h('button', { style: { ...css.btn, ...css.btnPrimary }, onClick: doSearch }, '检索'),
          ),
          results && h('div', { style: css.resultBox },
            h('div', { style: css.meta }, '命中 ' + (results.hits || []).length + ' 条'),
            ...(results.hits || []).slice(0, 12).map((r) => h('div', { key: r.id, style: css.row },
              h('span', { style: css.id }, '#' + r.id),
              h('span', { style: css.fact, title: r.text }, String(r.text).slice(0, 100)),
            )),
          ),
          h('div', { style: css.section },
            h('div', { style: css.h }, '记一条'),
            h('input', { style: css.input, placeholder: '事实内容（一句话）', value: text, onChange: (e) => setText(e.target.value) }),
            h('div', { style: { display: 'flex', gap: '6px', marginTop: '6px' } },
              h('input', { style: css.input, placeholder: '来源', value: source, onChange: (e) => setSource(e.target.value) }),
              h('input', { style: css.input, placeholder: '标签（逗号分隔）', value: tags, onChange: (e) => setTags(e.target.value) }),
            ),
            h('div', { style: css.btnRow },
              h('button', { style: { ...css.btn, ...css.btnPrimary }, onClick: doAdd }, '记入台账'),
              h('button', { style: css.btn, onClick: doMirror }, '镜像到 Obsidian'),
              h('button', { style: css.btn, onClick: openObsidian }, '在 Obsidian 打开'),
            ),
          ),
        ),
        msg && h('div', { style: { ...css.err, color: msg.ok ? '#6ee7b7' : undefined } }, msg.text),
      )
    }

    const css = {
      root: { padding: '12px 14px 16px', fontSize: '13px', color: 'var(--theme-text,#e6e6f0)', width: '100%', maxWidth: '1100px' },
      head: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '8px' },
      h: { fontWeight: 600, margin: '0 0 4px', fontSize: '16px', letterSpacing: '0.4px', background: 'linear-gradient(90deg,#a78bfa,#67e8f9)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' },
      sub: { color: 'var(--theme-text-secondary,#93c5fd)', fontSize: '11px' },
      miniBtn: { background: 'var(--theme-input-bg,#1a1a2e)', border: '1px solid var(--theme-border,#3a3a5a)', color: 'inherit', borderRadius: '6px', padding: '4px 9px', cursor: 'pointer', fontSize: '11px' },
      sectionTitle: { fontSize: '10px', color: 'var(--theme-text-secondary,#7c8db5)', margin: '8px 0 3px', letterSpacing: '0.5px' },
      chips: { display: 'flex', flexWrap: 'wrap', gap: '5px', margin: '2px 0 8px' },
      chip: { borderRadius: '999px', padding: '3px 9px', border: '1px solid var(--theme-border,#3a3a5a)', background: 'var(--theme-input-bg,#141428)', fontSize: '11px', whiteSpace: 'nowrap', userSelect: 'none' },
      detail: { marginTop: '10px', padding: '10px 12px', borderRadius: '9px', background: 'linear-gradient(135deg,rgba(120,90,220,0.12),rgba(40,180,220,0.07))', border: '1px solid rgba(167,139,250,0.35)' },
      detailHead: { display: 'flex', alignItems: 'center', gap: '10px' },
      kindBadge: { fontSize: '10px', padding: '2px 8px', borderRadius: '999px', background: 'rgba(167,139,250,0.25)', border: '1px solid rgba(167,139,250,0.5)' },
      detailText: { fontSize: '12px', lineHeight: 1.6, marginTop: '6px' },
      meta: { color: 'var(--theme-text-secondary,#8ea0c0)', fontSize: '10px', marginTop: '5px' },
      toolHead: { marginTop: '10px', paddingTop: '8px', borderTop: '1px solid var(--theme-border,#2e2e46)' },
      tools: { marginTop: '8px' },
      section: { marginTop: '10px' },
      row: { display: 'flex', gap: '6px', marginBottom: '6px', alignItems: 'baseline' },
      id: { color: 'var(--theme-text-secondary,#8ea0c0)', fontSize: '10px', minWidth: '32px' },
      fact: { flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
      input: { background: 'var(--theme-input-bg,#121224)', border: '1px solid var(--theme-border,#3a3a5a)', color: 'inherit', borderRadius: '6px', padding: '6px 9px', fontSize: '12px', flex: 1, outline: 'none', minWidth: 0 },
      btn: { background: 'var(--theme-input-bg,#1a1a2e)', border: '1px solid var(--theme-border,#3a3a5a)', color: 'inherit', borderRadius: '6px', padding: '5px 11px', cursor: 'pointer', fontSize: '12px' },
      btnPrimary: { background: 'linear-gradient(135deg,#6d5ce7,#9d5fd6)', borderColor: 'transparent', color: '#fff' },
      btnRow: { display: 'flex', gap: '6px', marginTop: '8px', flexWrap: 'wrap' },
      resultBox: { marginTop: '6px', padding: '7px 9px', borderRadius: '7px', background: 'rgba(120,160,240,0.07)', maxHeight: '220px', overflowY: 'auto' },
      err: { marginTop: '8px', fontSize: '11px', color: '#fca5a5' },
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.effect(() => ctx.slots.inject('settings.section', () =>
          ctx.slots.register({
            name: 'settings.section',
            id: 'dsh-memory-nebula',
            order: 60,
            label: () => '星云记忆',
          }, () => h(NebulaPanel)),
        ), 'dsh-memory: settings panel')
      },
    }
  },
})
