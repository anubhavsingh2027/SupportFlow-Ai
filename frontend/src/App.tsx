import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { BrowserRouter, NavLink, Route, Routes, Navigate, useNavigate } from "react-router-dom";
import axios from "axios";
import {
  Activity, BarChart3, Bell, CircleHelp, Inbox, LayoutDashboard,
  Menu, Moon, Plus, Search, Settings, Sun, Ticket, Users, X
} from "lucide-react";

const api = axios.create({ baseURL: import.meta.env.VITE_API_URL ?? "http://localhost:8000/api/v1", withCredentials: true });
type User = { id: string; name: string; email: string; role: string; organizationId: string };
type TicketItem = { _id: string; number: string; subject: string; status: string; priority: string; createdAt: string };

function Landing() {
  const navigate = useNavigate();
  return (
    <main className="landing">
      <nav className="landing-nav">
        <div className="brand"><span className="brand-mark">S</span><b>SupportFlow AI</b></div>
        <div className="landing-links"><a href="#features">Features</a><a href="#pricing">Pricing</a><a href="#about">About</a></div>
        <div className="nav-actions"><button className="button ghost" onClick={() => navigate("/login")}>Sign in</button><button className="button primary" onClick={() => navigate("/register")}>Start free</button></div>
      </nav>
      <section className="hero-section">
        <div className="eyebrow">AI-powered customer operations</div>
        <h1>Support that moves<br/><span>at the speed of your customers.</span></h1>
        <p>Unify conversations, automate triage, and give every agent the context they need.</p>
        <div className="hero-actions"><button className="button primary large" onClick={() => navigate("/register")}>Create workspace <span>→</span></button><button className="button secondary large" onClick={() => navigate("/login")}>View demo</button></div>
        <div className="trust"><span>✓ Enterprise-ready</span><span>✓ Tenant isolated</span><span>✓ Real-time</span></div>
      </section>
      <section className="product-preview" id="features">
        <aside><div className="preview-logo">S</div><span className="preview-nav active">▦ Overview</span><span className="preview-nav">▣ Tickets</span><span className="preview-nav">◎ Customers</span><span className="preview-nav">◫ Analytics</span></aside>
        <div className="preview-main"><div className="preview-top"><b>Good morning, Alex</b><div className="avatar">AL</div></div><div className="stat-grid"><div><span>Open tickets</span><strong>24</strong><small>↓ 12% this week</small></div><div><span>Avg. response</span><strong>8m</strong><small>↓ 2m faster</small></div><div><span>Resolution</span><strong>94%</strong><small>↑ 6% this month</small></div></div><div className="preview-chart"><b>Ticket volume</b><div className="bars">{[42,58,48,70,62,84,76,92,68,88,74,96].map((v,i)=><i key={i} style={{height:`${v}%`}} />)}</div></div></div>
      </section>
    </main>
  );
}

function AuthPage({ mode }: { mode: "login"|"register" }) {
  const navigate = useNavigate();
  const [form, setForm] = useState({ name:"", organizationName:"", email:"", password:"" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const endpoint = mode === "login" ? "/auth/login" : "/auth/register";
      const payload = mode === "login" ? {email:form.email,password:form.password} : form;
      const {data} = await api.post(endpoint,payload);
      localStorage.setItem("supportflow_user", JSON.stringify(data.data.user));
      localStorage.setItem("supportflow_refresh", data.data.refreshToken);
      navigate("/app");
    } catch (err: unknown) {
      const axiosError = err as { response?: { data?: { error?: { message?: string } } } };
      setError(axiosError.response?.data?.error?.message ?? "The service is unavailable. Start the backend and try again.");
    } finally { setBusy(false); }
  };
  return <main className="auth-page"><button className="brand auth-brand" onClick={() => navigate("/")}><span className="brand-mark">S</span><b>SupportFlow AI</b></button><form className="auth-card" onSubmit={submit}>
    <div className="eyebrow">{mode === "login" ? "Welcome back" : "Start in minutes"}</div><h2>{mode === "login" ? "Sign in to your workspace" : "Create your workspace"}</h2>
    {mode==="register" && <><label>Full name<input value={form.name} onChange={e=>setForm({...form,name:e.target.value})} required minLength={2}/></label><label>Organization<input value={form.organizationName} onChange={e=>setForm({...form,organizationName:e.target.value})} required minLength={2}/></label></>}
    <label>Work email<input type="email" value={form.email} onChange={e=>setForm({...form,email:e.target.value})} required/></label>
    <label>Password<input type="password" value={form.password} onChange={e=>setForm({...form,password:e.target.value})} required minLength={mode==="login"?1:12}/></label>
    {error && <div className="form-error">{error}</div>}<button className="button primary full" disabled={busy}>{busy?"Please wait…":mode==="login"?"Sign in":"Create workspace"}</button>
    <p className="auth-switch">{mode==="login"?"New to SupportFlow?":"Already have a workspace?"} <button type="button" onClick={()=>navigate(mode==="login"?"/register":"/login")}>{mode==="login"?"Create account":"Sign in"}</button></p>
  </form></main>;
}

function Shell() {
  const navigate = useNavigate();
  const [collapsed]=useState(false);
  const [dark,setDark]=useState(false);
  const [mobile,setMobile]=useState(false);
  const [user,setUser]=useState<User|null>(null);
  useEffect(()=>{ const saved=localStorage.getItem("supportflow_user"); if(saved) setUser(JSON.parse(saved)); },[]);
  const logout=()=>{localStorage.removeItem("supportflow_user");localStorage.removeItem("supportflow_refresh");navigate("/login");};
  return <div className={`app-shell ${collapsed?"collapsed":""} ${dark?"dark":""}`}>
    <aside className={`sidebar ${mobile?"open":""}`}><button className="brand app-brand" onClick={()=>navigate("/app")}><span className="brand-mark">S</span>{!collapsed&&<b>SupportFlow</b>}</button>
      <nav><NavLink to="/app" end><LayoutDashboard/><span>Overview</span></NavLink><NavLink to="/app/tickets"><Inbox/><span>Ticket inbox</span><b className="nav-count">4</b></NavLink><NavLink to="/app/customers"><Users/><span>Customers</span></NavLink><NavLink to="/app/analytics"><BarChart3/><span>Analytics</span></NavLink></nav>
      <div className="sidebar-bottom"><button><CircleHelp/><span>Help center</span></button><button><Settings/><span>Settings</span></button><div className="profile"><div className="avatar">{(user?.name??"Guest").split(" ").map(v=>v[0]).join("").slice(0,2)}</div>{!collapsed&&<div><b>{user?.name??"Guest"}</b><small>{user?.role?.replaceAll("_"," ").toLowerCase()??"Customer"}</small></div>}<button className="icon-button" onClick={logout}><X/></button></div></div>
    </aside>
    {mobile&&<button className="overlay" onClick={()=>setMobile(false)} aria-label="Close menu"/>}
    <main className="workspace"><header><button className="mobile-menu" onClick={()=>setMobile(true)}><Menu/></button><button className="search"><Search/><span>Search tickets, customers…</span><kbd>⌘ K</kbd></button><button className="icon-button" onClick={()=>setDark(!dark)}>{dark?<Sun/>:<Moon/>}</button><button className="icon-button notification"><Bell/><i/></button></header>
      <div className="workspace-content">
        <Routes>
          <Route index element={<Dashboard />} />
          <Route path="tickets" element={<Tickets />} />
          <Route path="customers" element={<SimplePage title="Customers" icon={<Users />} />} />
          <Route path="analytics" element={<SimplePage title="Analytics" icon={<BarChart3 />} />} />
          <Route path="*" element={<Navigate to="/app" />} />
        </Routes>
      </div>
    </main>
  </div>;
}

function Dashboard() {
  const [stats,setStats]=useState({totalTickets:0,openTickets:0,resolvedTickets:0,escalatedTickets:0});
  const [loading,setLoading]=useState(true);
  useEffect(()=>{
    api.get("/analytics/dashboard").then(r=>setStats(r.data.data)).catch(()=>{}).finally(()=>setLoading(false));
  },[]);
  const cards=[["Open tickets",stats.openTickets,"—","purple"],["Resolved",stats.resolvedTickets,"—","green"],["Escalated",stats.escalatedTickets,"—","orange"],["Total tickets",stats.totalTickets,"—","blue"]] as const;
  return <><div className="page-heading"><div><div className="breadcrumb">Workspace / Overview</div><h1>Good morning</h1></div><button className="button primary"><Plus/> New ticket</button></div>
    <div className="metric-grid">{cards.map(([label,value,trend,color])=>loading?<div className="metric skeleton" key={label}/>:<div className="metric" key={label}><div className={`metric-icon ${color}`}><Activity/></div><div><span>{label}</span><strong>{value}</strong></div><small>{trend}</small></div>)}</div>
    <section className="content-grid"><div className="panel"><div className="panel-heading"><div><h3>Ticket volume</h3><p>Created in the last 7 days</p></div><select aria-label="Date range"><option>Last 7 days</option><option>Last 30 days</option></select></div><div className="chart"><div className="chart-lines"><i/><i/><i/><i/></div><svg viewBox="0 0 700 220" preserveAspectRatio="none"><defs><linearGradient id="area" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#6d5dfc" stopOpacity=".25"/><stop offset="100%" stopColor="#6d5dfc" stopOpacity="0"/></linearGradient></defs><path d="M0 170 C70 150 80 130 140 145 S220 80 280 115 S350 165 420 100 S510 70 560 92 S630 55 700 75 L700 220 L0 220Z" fill="url(#area)"/><path d="M0 170 C70 150 80 130 140 145 S220 80 280 115 S350 165 420 100 S510 70 560 92 S630 55 700 75" fill="none" stroke="#6d5dfc" strokeWidth="4"/></svg></div></div>
    <div className="panel activity"><div className="panel-heading"><div><h3>Live activity</h3><p>Latest workspace events</p></div></div><div className="activity-list"><p><i className="dot purple"/>Ticket data is connected to MongoDB</p><p><i className="dot green"/>AI service supports offline fallback</p><p><i className="dot orange"/>Tenant isolation is enforced</p></div></div></section></>;
}

function Tickets() {
  const [tickets,setTickets]=useState<TicketItem[]>([]);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [subject,setSubject]=useState("");
  const [description,setDescription]=useState("");
  const [creating,setCreating]=useState(false);
  const load=()=>{setLoading(true);api.get("/tickets").then(r=>setTickets(r.data.data.tickets)).catch(e=>setError(e.response?.data?.error?.message??"Could not load tickets")).finally(()=>setLoading(false));};
  useEffect(load,[ ]);
  const create=async(e:FormEvent)=>{e.preventDefault();setCreating(true);try{await api.post("/tickets",{subject,description});setSubject("");setDescription("");load();}catch{setError("Could not create ticket")}finally{setCreating(false)}};
  return <><div className="page-heading"><div><div className="breadcrumb">Workspace / Tickets</div><h1>Ticket inbox</h1></div><button className="button primary" onClick={()=>document.querySelector<HTMLFormElement>("form.ticket-create")?.scrollIntoView({behavior:"smooth"})}><Plus/> New ticket</button></div>
    {error&&<div className="form-error">{error}</div>}
    <div className="ticket-layout"><section className="panel table-panel"><div className="table-toolbar"><div className="tabs"><button className="active">All tickets</button><button>Open</button><button>Mine</button></div><button className="filter">☷ Filter</button></div>
      {loading?<div className="loading-list"><i/><i/><i/></div>:tickets.length===0?<div className="empty-state"><Ticket/><h3>No tickets yet</h3><p>Create the first ticket to begin.</p></div>:<table><thead><tr><th>Ticket</th><th>Status</th><th>Priority</th><th>Created</th></tr></thead><tbody>{tickets.map(t=><tr key={t._id}><td><b>{t.number}</b><span>{t.subject}</span></td><td><i className={`status ${t.status.toLowerCase()}`}>{t.status.replaceAll("_"," ")}</i></td><td>{t.priority}</td><td>{new Date(t.createdAt).toLocaleDateString()}</td></tr>)}</tbody></table>}
    </section><form className="panel ticket-create" onSubmit={create}><h3>Create ticket</h3><label>Subject<input value={subject} onChange={e=>setSubject(e.target.value)} required minLength={3}/></label><label>Description<textarea value={description} onChange={e=>setDescription(e.target.value)} required minLength={10}/></label><button className="button primary full" disabled={creating}>{creating?"Creating…":"Create ticket"}</button></form></div></>;
}

function SimplePage({title,icon}:{title:string;icon:ReactNode}){return <div className="simple-page"><div className="breadcrumb">Workspace / {title}</div><div className="empty-state"><div className="empty-icon">{icon}</div><h1>{title}</h1><p>This workspace is ready for live tenant data.</p></div></div>}

export default function App(){
  return <BrowserRouter><Routes><Route path="/" element={<Landing/>}/><Route path="/login" element={<AuthPage mode="login"/>}/><Route path="/register" element={<AuthPage mode="register"/>}/><Route path="/app/*" element={<Shell/>}/></Routes></BrowserRouter>;
}
