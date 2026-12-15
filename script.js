function recordRowHTML(){
return `
<div class="recordRow"
style="
border:1px solid #ddd;
border-radius:12px;
padding:15px;
margin-bottom:12px;
">

<div style="
display:grid;
grid-template-columns:repeat(6,1fr);
gap:10px;
">

<div>
<label>Date</label>
<input type="date" class="rowDate">
</div>

<div>
<label>Time In</label>
<input
type="text"
class="rowTimeIn"
placeholder="8:00 AM"
onblur="autoFormatTime(this)"
onpaste="handlePaste(event,this)">
</div>

<div>
<label>Time Out</label>
<input
type="text"
class="rowTimeOut"
placeholder="5:00 PM"
onblur="autoFormatTime(this)"
onpaste="handlePaste(event,this)">
</div>

<div>
  <label>Late</label>
  <input
    type="number"
    class="rowLate"
    min="0"
    placeholder="0">
</div>

<div>
  <label>Break</label>
  <input
    type="number"
    class="rowBreak"
    min="0"
    placeholder="0">
</div>

<div>
  <label>MIA</label>
  <input
    type="number"
    class="rowMia"
    min="0"
    placeholder="0">
</div>

</div>

<div style="margin-top:10px;text-align:right;">

<button
type="button"
class="btn-danger"
onclick="this.closest('.recordRow').remove()">

🗑 Remove

</button>

</div>

</div>
`;

}

function addRecordRow(){

recordContainer.insertAdjacentHTML(
"beforeend",
recordRowHTML()
);

}

function addMultipleRecords(){

  if(!employeeSelect.value){
    alert("Please select employee.");
    employeeSelect.focus();
    return;
  }

  const emp = employees.find(e => e.name === employeeSelect.value);

  if(!emp){
    alert("Selected employee was not found.");
    return;
  }

  const rows = [...document.querySelectorAll(".recordRow")];

  if(rows.length === 0){
    alert("Please add at least one row.");
    return;
  }

  let added = 0;
  let invalidRow = null;

  for(const row of rows){
    const date = row.querySelector(".rowDate").value.trim();
    const timeInRaw = row.querySelector(".rowTimeIn").value.trim();
    const timeOutRaw = row.querySelector(".rowTimeOut").value.trim();

    // Completely blank rows are allowed and ignored.
    if(!date && !timeInRaw && !timeOutRaw) continue;

    // Skip rows that are incomplete instead of throwing an error.
    if (!date || !timeInRaw || !timeOutRaw) {
    continue;
}

    const in24 = normalizeTimeInput(convertTo24Hour(timeInRaw));
    const out24 = normalizeTimeInput(convertTo24Hour(timeOutRaw));

// Skip rows with invalid time instead of stopping everything.
    if (!in24 || !out24) {
    continue;
}
    const breakMinutes = Math.max(0, Math.floor(+row.querySelector(".rowBreak").value || 0));
    const miaMinutes = Math.max(0, Math.floor(+row.querySelector(".rowMia").value || 0));
    const lateMinutes = Math.max(0, Math.floor(+row.querySelector(".rowLate").value || 0));

    let rawMinutes = calcMinutes(date, in24, out24, breakMinutes / 60);

    if(!Number.isFinite(rawMinutes) || rawMinutes < 0){
      invalidRow = row;
      break;
    }

    let finalMinutes = Math.max(0, Math.round(rawMinutes - miaMinutes - lateMinutes));
    const finalHours = finalMinutes / 60;

    data.unshift({
      name: emp.name,
      date,
      hours: finalHours,
      minutes: finalMinutes,
      break: breakMinutes,
      mia: miaMinutes,
      late: lateMinutes,
      salary: (finalHours * (+emp.rate || 0)).toFixed(2),
      dollar: (finalHours * (+emp.dollarRate || 0)).toFixed(2),
      timeIn: in24,
      timeOut: out24
    });

    added++;
  }

  if(added === 0){
    alert("Please fill in at least one record.");
    return;
  }

  // Save all records
  saveAll();
  render();

// Keep the dates for the next entries
const savedDates = [...document.querySelectorAll(".rowDate")]
    .map(input => input.value);

// Clear only the editable fields
document.querySelectorAll(".recordRow").forEach(row => {
    row.querySelector(".rowTimeIn").value = "";
    row.querySelector(".rowTimeOut").value = "";
    row.querySelector(".rowLate").value = "";
    row.querySelector(".rowBreak").value = "";
    row.querySelector(".rowMia").value = "";
});

// Restore the dates
document.querySelectorAll(".rowDate").forEach((input, i) => {
    input.value = savedDates[i] || "";
});

// Keep employee selected
employeeSelect.focus();

alert(`${added} record(s) saved successfully.`);
}

function closeAddModal(){

addModal.style.display="none";

}

function toggleClearBtn(){
  clearBtn.style.display = searchInput.value ? "block" : "none";
}

function clearSearch(){
  searchInput.value = "";
  toggleClearBtn();
  render();
}

let employees = JSON.parse(localStorage.getItem("employees")) || [];
let data = JSON.parse(localStorage.getItem("payrollData")) || [];
let weeklyIncentives = JSON.parse(localStorage.getItem("weeklyIncentives")) || {};
let editIndex = null;

function incentiveKey(name, cutoff){
  return `${name}||${cutoff}`;
}

function getWeeklyIncentive(name, cutoff){
  const value = weeklyIncentives[incentiveKey(name, cutoff)];
  return Number.isFinite(+value) ? Math.max(0, +value) : 0;
}

function migrateExistingIncentives(){
  // Existing weekly incentive entries are retained. New entries are keyed
  // to the manually selected cutoff range.
}

const saveAll = () => {
  localStorage.setItem("employees", JSON.stringify(employees));
  localStorage.setItem("payrollData", JSON.stringify(data));
  localStorage.setItem("weeklyIncentives", JSON.stringify(weeklyIncentives));
};

/* ================= TIME CALCULATION ================= */

// Calculate scheduled clock-time minutes, not elapsed timestamp minutes.
// This avoids daylight-saving-time changes adding or removing an hour.
// Supports overnight shifts (for example, 22:00 to 04:00 = 360 minutes).
// The fourth argument is break duration in HOURS, matching existing calls.
function calcMinutes(date, t1, t2, b=0){
  const parseClockTime = (value) => {
    if (typeof value !== "string" || !/^\d{1,2}:\d{2}$/.test(value)) {
      return NaN;
    }

    const [hours, minutes] = value.split(":").map(Number);
    if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
      return NaN;
    }

    return hours * 60 + minutes;
  };

  const startMinutes = parseClockTime(t1);
  let endMinutes = parseClockTime(t2);

  if (!Number.isFinite(startMinutes) || !Number.isFinite(endMinutes)) {
    return NaN;
  }

  // If the end time is earlier than the start time, the shift ends next day.
  if (endMinutes < startMinutes) {
    endMinutes += 24 * 60;
  }

  const breakMinutes = Math.max(0, Number(b) || 0) * 60;
  return Math.max(0, endMinutes - startMinutes - breakMinutes);
}

function calcHours(date,t1,t2,b=0){
  return calcMinutes(date,t1,t2,b) / 60;
}

function formatDuration(minutes){
  minutes = Math.round(minutes || 0);
  let h = Math.floor(minutes / 60);
  let m = minutes % 60;
  return `${h}h ${m}m`;
}

function toMinutes(val){
  return Math.round((+val || 0) * 60);
}

/* ================= EMPLOYEES ================= */

function openEmployeeModal(){renderEmployees();employeeModal.style.display="flex";}
function closeEmployeeModal(){employeeModal.style.display="none";}

function addEmployee(){
  let name=empName.value.trim();
  if(!name)return;
  employees.push({
    name,
    rate:+empRate.value||0,
    dollarRate:+empDollarRate.value||0
  });
  saveAll();renderEmployees();
}

function renderEmployees(){
  empList.innerHTML="";
  employees.forEach((e,i)=>{
    empList.innerHTML+=`<div>${e.name} ₱${e.rate} $${e.dollarRate}
    <button onclick="editEmployee(${i})">Edit</button>
    <button onclick="deleteEmployee(${i})">Delete</button></div>`;
  });
}

function editEmployee(i){
  let e = employees[i];

  let oldName = e.name;

  let newName = prompt("Name", e.name);
  if(!newName) return;

  let newRate = +prompt("₱ Rate", e.rate) || 0;
  let newDollar = +prompt("$ Rate", e.dollarRate) || 0;

  // ✅ Update employee master data
  employees[i] = {
    name: newName,
    rate: newRate,
    dollarRate: newDollar
  };

  // ✅ 🔥 Sync ALL records (name + salary + dollar)
  data.forEach(d => {
    if(d.name === oldName){

      // update name
      d.name = newName;

      // 🔥 ALWAYS recalc using stored minutes (BEST SOURCE)
      let hours = d.minutes / 60;

      d.salary = (hours * newRate).toFixed(2);
      d.dollar = (hours * newDollar).toFixed(2);
    }
  });

  saveAll();
  renderEmployees();
  render();
}

function deleteEmployee(i){
  if(confirm("Delete employee?")){
    employees.splice(i,1);
    saveAll();renderEmployees();render();
  }
}

function normalizeTimeInput(value){
  if(!value) return "";

  value = value.toString().trim().toUpperCase();

  // ✅ Remove seconds from:
  // 11:30:00
  // 11:30:00 AM
  // 11:30:00PM
  value = value.replace(
    /^(\d{1,2}):(\d{2}):\d{2}\s*(AM|PM)?$/,
    (match,h,m,ap) => `${h}:${m}${ap ? " " + ap : ""}`
  );

  // AM / PM format
  let ampm = value.match(/^(\d{1,2})(?::(\d{2}))?\s*(AM|PM)$/);

  if(ampm){
    let h = parseInt(ampm[1],10);
    let m = ampm[2] || "00";
    let ap = ampm[3];

    if(h < 1 || h > 12) return "";

    if(ap === "PM" && h !== 12) h += 12;
    if(ap === "AM" && h === 12) h = 0;

    return `${h.toString().padStart(2,'0')}:${m}`;
  }

  // Already HH:MM
  if(/^\d{1,2}:\d{2}$/.test(value)){
    let [h,m] = value.split(":");

    h = parseInt(h,10);

    if(h > 23 || parseInt(m,10) > 59) return "";

    return `${h.toString().padStart(2,'0')}:${m}`;
  }

  // Decimal time
  if(/^\d+(\.\d+)?$/.test(value) && value.includes(".")){
    let num = parseFloat(value);
    let h = Math.floor(num);
    let m = Math.round((num - h) * 60);

    if(h > 23) return "";

    if(m === 60){
      h++;
      m = 0;
    }

    return `${h.toString().padStart(2,'0')}:${m.toString().padStart(2,'0')}`;
  }

  // 600 = 06:00
  if(/^\d{3,4}$/.test(value)){
    let str = value.padStart(4,'0');
    let h = parseInt(str.slice(0,2),10);
    let m = parseInt(str.slice(2),10);

    if(h > 23 || m > 59) return "";

    return `${str.slice(0,2)}:${str.slice(2)}`;
  }

  // 6 = 06:00
  if(/^\d{1,2}$/.test(value)){
    let h = parseInt(value,10);

    if(h > 23) return "";

    return `${h.toString().padStart(2,'0')}:00`;
  }

  return "";
}


function autoFormatTime(input){
  const original = input.value.trim();
  if(!original) return;

  const normalized = normalizeTimeInput(convertTo24Hour(original));
  if(!normalized){
    input.classList.add("input-error");
    return;
  }

  input.value = formatTime(normalized);
  input.classList.remove("input-error");
}

function handlePaste(event, input){
  event.preventDefault();
  const pasted = (event.clipboardData || window.clipboardData).getData("text").trim();
  input.value = pasted;

  setTimeout(() => {
    autoFormatTime(input);
  }, 0);
}

/* ================= ADD ================= */

function openAddModal(){

  if(employees.length === 0){
    alert("Please add employee first.");
    return;
  }

  // Load employee dropdown
  employeeSelect.innerHTML =
    '<option value="">-- Select Employee --</option>';

  employees.forEach(emp => {
    employeeSelect.innerHTML += `
      <option value="${emp.name}">
        ${emp.name}
      </option>
    `;
  });

// Only create rows the first time
if(recordContainer.children.length === 0){
    for(let i = 0; i < 7; i++){
        addRecordRow();
    }
}

  addModal.style.display = "flex";

  setTimeout(() => {
    employeeSelect.focus();
  }, 100);
}

function convertTo24Hour(t){
  if(t == null) return "";
  t = t.toString().trim().toUpperCase();

  let match = t.match(/^(\d{1,2})(?::(\d{2}))?\s*(AM|PM)$/);

  if(match){
    let h = parseInt(match[1], 10);
    let m = match[2] || "00";
    let ap = match[3];

    if(h < 1 || h > 12 || +m > 59) return "";

    if(ap === "PM" && h !== 12) h += 12;
    if(ap === "AM" && h === 12) h = 0;

    return `${h.toString().padStart(2,'0')}:${m}`;
  }

  return t;
}

/* ================= EDIT ================= */

function openEdit(i){
  editIndex = i;
  let d = data[i];

  editName.value = d.name;
  editDate.value = d.date;
  editTimeIn.value = normalizeTimeInput(d.timeIn) || d.timeIn;
  editTimeOut.value = normalizeTimeInput(d.timeOut) || d.timeOut;
  editBreak.value = d.break ? d.break : '';
  editMia.value = d.mia ? d.mia : '';
  editLate.value = d.late ? d.late : '';
  editModal.style.display = "flex";
}

function closeEditModal(){editModal.style.display="none";}

function saveEdit(){

  if(editIndex == null || !data[editIndex]) return;

  const newName = editName.value.trim();
  const newDate = editDate.value;

  if(!newName || !newDate || !editTimeIn.value || !editTimeOut.value){
    alert("Please complete employee, date, time in, and time out.");
    return;
  }

  const emp = employees.find(e => e.name === newName);

  if(!emp){
    alert("Employee not found. Please select a valid employee.");
    return;
  }

  const timeInFixed = normalizeTimeInput(convertTo24Hour(editTimeIn.value));
  const timeOutFixed = normalizeTimeInput(convertTo24Hour(editTimeOut.value));

  if(!timeInFixed || !timeOutFixed){
    alert("Please enter valid time values.");
    return;
  }

  const breakMinutes = Math.max(0, Math.floor(+editBreak.value || 0));
  const miaMinutes = Math.max(0, Math.floor(+editMia.value || 0));
  const lateMinutes = Math.max(0, Math.floor(+editLate.value || 0));

  let rawMinutes = calcMinutes(
    newDate,
    timeInFixed,
    timeOutFixed,
    breakMinutes / 60
  );

  if(!Number.isFinite(rawMinutes)){
    alert("Unable to calculate the selected time range.");
    return;
  }

  const finalMinutes = Math.max(0, Math.round(rawMinutes - miaMinutes - lateMinutes));
  const finalHours = finalMinutes / 60;

  const d = data[editIndex];
  d.name = newName;
  d.date = newDate;
  d.timeIn = timeInFixed;
  d.timeOut = timeOutFixed;
  d.break = breakMinutes;
  d.mia = miaMinutes;
  d.late = lateMinutes;
  d.minutes = finalMinutes;
  d.hours = finalHours;
  d.salary = (finalHours * (+emp.rate || 0)).toFixed(2);
  d.dollar = (finalHours * (+emp.dollarRate || 0)).toFixed(2);

  saveAll();
  render();
  closeEditModal();
}

/* ================= CLEAR ================= */

function openClearModal(){clearModal.style.display="flex";}
function closeClearModal(){clearModal.style.display="none";}
function confirmClear(){data=[];saveAll();render();closeClearModal();}

/* ================= MANUAL CUTOFF ================= */

let activeCutoff = JSON.parse(localStorage.getItem("activePayrollCutoff")) || {
  from: "",
  to: ""
};

function cutoffLabel(){
  return activeCutoff.from && activeCutoff.to
    ? `${activeCutoff.from} to ${activeCutoff.to}`
    : "";
}

function getCutoff(){
  return cutoffLabel();
}

function openCutoffModal(){
  document.getElementById("cutoffFromDate").value = activeCutoff.from || "";
  document.getElementById("cutoffToDate").value = activeCutoff.to || "";
  document.getElementById("cutoffModal").style.display = "flex";
}

function closeCutoffModal(){
  document.getElementById("cutoffModal").style.display = "none";
}

function saveCutoff(){
  const from = document.getElementById("cutoffFromDate").value;
  const to = document.getElementById("cutoffToDate").value;
  if(!from || !to){ alert("Please select both cutoff dates."); return; }
  if(from > to){ alert("From Date cannot be later than To Date."); return; }

  activeCutoff = { from, to };
  localStorage.setItem("activePayrollCutoff", JSON.stringify(activeCutoff));
  closeCutoffModal();
  render();
}

function updateCutoffStatus(){
  const status = document.getElementById("cutoffStatus");
  if(status){
    status.textContent = cutoffLabel()
      ? `Selected cutoff: ${cutoffLabel()}`
      : "Selected cutoff: Not set — click Set Cutoff Date";
  }
}

function recordIsInCutoff(record){
  return !!(activeCutoff.from && activeCutoff.to &&
    record.date >= activeCutoff.from && record.date <= activeCutoff.to);
}

/* ================= PAYSLIP ================= */

function openPayslipRange(name, presetRange){
  const [presetFrom, presetTo] = String(presetRange || "").split(" to ");
  const today = new Date();
  const todayKey = `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,"0")}-${String(today.getDate()).padStart(2,"0")}`;

  let modal = document.getElementById("payslipRangeModal");
  if(!modal){
    modal = document.createElement("div");
    modal.id = "payslipRangeModal";
    modal.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,.48);display:flex;align-items:center;justify-content:center;z-index:100000;padding:16px;";
    modal.innerHTML = `
      <div style="background:#fff;color:#222;border-radius:16px;padding:22px;width:min(440px,100%);box-shadow:0 12px 40px rgba(0,0,0,.25);">
        <h3 style="margin:0 0 6px;">Generate Payslip</h3>
        <div id="payslipRangeEmployee" style="color:#666;margin-bottom:18px;"></div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
          <label style="font-size:13px;font-weight:600;">From Date
            <input id="payslipFromDate" type="date" style="display:block;box-sizing:border-box;width:100%;margin-top:6px;padding:10px;border:1px solid #ccc;border-radius:8px;">
          </label>
          <label style="font-size:13px;font-weight:600;">To Date
            <input id="payslipToDate" type="date" style="display:block;box-sizing:border-box;width:100%;margin-top:6px;padding:10px;border:1px solid #ccc;border-radius:8px;">
          </label>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:20px;">
          <button type="button" id="cancelPayslipRange" style="padding:10px 16px;border:0;border-radius:8px;background:#eee;cursor:pointer;">Cancel</button>
          <button type="button" id="generatePayslipRange" style="padding:10px 16px;border:0;border-radius:8px;background:#16b6bd;color:#fff;font-weight:600;cursor:pointer;">Generate Payslip</button>
        </div>
      </div>`;
    document.body.appendChild(modal);
    modal.addEventListener("click", event => {
      if(event.target === modal) modal.style.display = "none";
    });
    modal.querySelector("#cancelPayslipRange").addEventListener("click", () => {
      modal.style.display = "none";
    });
  }

  modal.dataset.employee = name;
  modal.querySelector("#payslipRangeEmployee").textContent = `Employee: ${name}`;
  modal.querySelector("#payslipFromDate").value = presetFrom || todayKey;
  modal.querySelector("#payslipToDate").value = presetTo || todayKey;
  modal.querySelector("#generatePayslipRange").onclick = () => {
    const fromDate = modal.querySelector("#payslipFromDate").value;
    const toDate = modal.querySelector("#payslipToDate").value;
    if(!fromDate || !toDate){
      alert("Please select both From Date and To Date.");
      return;
    }
    if(fromDate > toDate){
      alert("From Date cannot be later than To Date.");
      return;
    }
    modal.style.display = "none";
    showPayslip(name, fromDate, toDate);
  };
  modal.style.display = "flex";
}

function showPayslip(name, fromDate, toDate){
  // Backward compatibility: a single "YYYY-MM-DD to YYYY-MM-DD" argument
  // is treated as the selected date range.
  if(toDate === undefined && typeof fromDate === "string" && fromDate.includes(" to ")){
    [fromDate, toDate] = fromDate.split(" to ");
  }

  if(!fromDate || !toDate || fromDate > toDate){
    alert("Please select a valid payslip date range.");
    return;
  }

  let rows = data
    .filter(d => d.name == name && d.date >= fromDate && d.date <= toDate)
    .sort((a,b) => new Date(a.date) - new Date(b.date));

  const includesSelectedCutoff = !!cutoffLabel() && rows.some(r => recordIsInCutoff(r));
  const incentive = includesSelectedCutoff
    ? getWeeklyIncentive(name, cutoffLabel()) : 0;

  const cutoff = `${fromDate} to ${toDate}`;
  window.currentPayslip = { name, cutoff, incentive };

  let emp = employees.find(e => e.name === name);
  let isDollar = emp && emp.dollarRate > 0;
  let rateDisplay = isDollar ? `$${emp.dollarRate}/hr` : `₱${emp.rate}/hr`;

  let th = 0, tb = 0, tm = 0, tl = 0, ts = 0, td = 0;
  let tableRows = "";

  // Include every calendar date in the selected range, even without a shift.
  const [sy, sm, sd] = fromDate.split("-").map(Number);
  const [ey, em, ed] = toDate.split("-").map(Number);
  const cursor = new Date(sy, sm - 1, sd);
  const lastDate = new Date(ey, em - 1, ed);

  while(cursor <= lastDate){
    const dateKey = [
      cursor.getFullYear(),
      String(cursor.getMonth()+1).padStart(2,"0"),
      String(cursor.getDate()).padStart(2,"0")
    ].join("-");
    const dayRows = rows.filter(r => r.date === dateKey);

    if(dayRows.length === 0){
      tableRows += `
        <tr>
          <td>${dateKey}</td><td>-</td><td>-</td><td>0:00</td>
          <td>0h 0m</td><td>0h 0m</td><td>0h 0m</td>
          <td>${isDollar ? "$0.00" : "₱0.00"}</td>
        </tr>`;
    } else {
      dayRows.forEach(r => {
        const timeInValue = r.timeIn || r.timein || r.inTime || "";
        const timeOutValue = r.timeOut || r.timeout || r.outTime || "";

        th += +r.hours || 0;
        tb += +(r.break || 0);
        tm += +(r.mia || 0);
        tl += +(r.late || 0);
        ts += +(r.salary || 0);
        td += +(r.dollar || 0);

        tableRows += `
          <tr>
            <td>${r.date}</td>
            <td>${formatTime(timeInValue)}</td>
            <td>${formatTime(timeOutValue)}</td>
            <td>${toHHMM(r.hours)}</td>
            <td>${minutesToHHMM(r.late)}</td>
            <td>${minutesToHHMM(r.break)}</td>
            <td>${minutesToHHMM(r.mia)}</td>
            <td>${isDollar ? '$' + (+r.dollar || 0).toFixed(2) : '₱' + (+r.salary || 0).toFixed(2)}</td>
          </tr>`;
      });
    }
    cursor.setDate(cursor.getDate()+1);
  }

  const basePay = isDollar ? td : ts;
  const totalPay = basePay + incentive;
  const money = value => isDollar ? '$' + value.toFixed(2) : '₱' + value.toFixed(2);

  const html = `
    <div class="payslip-header">
      <h2>💼 Payslip</h2>
      <div>Outgrow Payroll System</div>
    </div>
    <div class="payslip-body">
      <div class="payslip-info">
        <div>
          <strong>Employee:</strong> ${name}<br>
          <strong>Rate:</strong> ${rateDisplay}
        </div>
        <div><strong>Cutoff:</strong> ${fromDate} to ${toDate}</div>
      </div>
      <table class="payslip-table">
        <tr>
          <th>Date</th><th>Time In</th><th>Time Out</th><th>Hours</th>
          <th>Late</th><th>Break</th><th>MIA</th><th>Pay</th>
        </tr>
        ${tableRows}
      </table>
      <div class="payslip-total">
        <div><strong>Total:</strong> ${toHHMM(th)}</div>
        <div>Break: ${minutesToHHMM(tb)} | MIA: ${minutesToHHMM(tm)} | Late: ${minutesToHHMM(tl)}</div>
        ${incentive > 0 ? `<div><strong>Base Pay:</strong> ${money(basePay)}</div>
        <div><strong>Incentive:</strong> ${money(incentive)}</div>` : ""}
        <div><strong>Net Pay:</strong> ${money(totalPay)}</div>
      </div>
      <div class="payslip-footer">
        <button onclick="downloadPayslipPNG()">🖼 Save PNG</button>
        <button onclick="payslipModal.style.display='none'">Close</button>
      </div>
    </div>`;

  payslipContent.innerHTML = html;
  payslipModal.style.display = "flex";
}

function formatTime(t){
  if(!t) return "-";

  t = t.toString().trim().toUpperCase();

  // Normalize first
  t = normalizeTimeInput(t);

  if(!t) return "-";

  let parts = t.split(":");

  let h = parseInt(parts[0],10);
  let m = parts[1];

  let ampm = h >= 12 ? "PM" : "AM";

  h = h % 12;
  if(h === 0) h = 12;

  return `${h}:${m} ${ampm}`;
}

function toHHMM(val){
  let h = Math.floor(val);
  let m = Math.round((val - h) * 60);

  if(m === 60){
    h++;
    m = 0;
  }

  return `${h}:${m.toString().padStart(2,'0')}`;
}

/* ================= EXPORT ================= */

function buildWeeklyExportRows(cutoff){
  const grouped = {};
  data.forEach(d => {
    if(!recordIsInCutoff(d)) return;
    const key = incentiveKey(d.name, cutoff);
    if(!grouped[key]) grouped[key] = {name:d.name, cutoff, minutes:0};
    grouped[key].minutes += +(d.minutes || 0);
  });
  return Object.values(grouped).sort((a,b)=>a.name.localeCompare(b.name));
}

function weeklyCsv(cutoff){
  const rows = buildWeeklyExportRows(cutoff);
  if(!rows.length) return "";
  let csv = "Employee,Cutoff,Hours,Peso Pay,Dollar Pay,Incentive,Total Pay\n";
  rows.forEach(g=>{
    const emp = employees.find(e => e.name === g.name);
    const hours = g.minutes / 60;
    const hoursFormatted = `${Math.floor(g.minutes/60)}:${String(g.minutes%60).padStart(2,'0')}`;
    const pesoPay = emp && +emp.rate > 0 ? (hours * +emp.rate).toFixed(2) : "";
    const dollarPay = emp && +emp.dollarRate > 0 ? (hours * +emp.dollarRate).toFixed(2) : "";
    const incentive = getWeeklyIncentive(g.name, cutoff);
    const basePay = emp && +emp.dollarRate > 0 ? +dollarPay || 0 : +pesoPay || 0;
    const totalPay = (basePay + incentive).toFixed(2);
    csv += [g.name,g.cutoff,hoursFormatted,pesoPay,dollarPay,incentive.toFixed(2),totalPay].map(csvEscape).join(",") + "\n";
  });
  return csv;
}

function exportCSV(){
  if(!cutoffLabel()){ alert("Please set a cutoff date first."); return; }
  const currentCutoff = cutoffLabel();
  const csv = weeklyCsv(currentCutoff);
  if(!csv){ alert("No records found within the selected cutoff."); return; }
  const a=document.createElement("a");
  a.href=URL.createObjectURL(new Blob(["\uFEFF"+csv],{type:"text/csv;charset=utf-8;"}));
  a.download=formatCutoffFilename(currentCutoff);
  a.click();
}

function formatCutoffFilename(cutoff){
  const parts = String(cutoff || "").split(" to ");
  if(parts.length !== 2) return "weekly_cutoff.csv";

  // Parse YYYY-MM-DD as calendar values, not Date("YYYY-MM-DD").
  // Date-only ISO strings are treated as UTC and can shift one day
  // backward on computers in time zones west of UTC.
  const startMatch = parts[0].trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const endMatch = parts[1].trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if(!startMatch || !endMatch) return "weekly_cutoff.csv";

  const year = Number(startMatch[1]);
  const month = Number(startMatch[2]);
  const startDay = Number(startMatch[3]);
  const endDay = Number(endMatch[3]);

  if(month < 1 || month > 12 || startDay < 1 || startDay > 31 || endDay < 1 || endDay > 31){
    return "weekly_cutoff.csv";
  }

  const monthName = [
    "January","February","March","April","May","June",
    "July","August","September","October","November","December"
  ][month - 1];

  return `${monthName}_${startDay}-${endDay}_cutoff.csv`;
}



/* ================= ATTENDANCE PDF IMPORT ================= */

function pdfDurationToMinutes(value){
  const match = String(value || "").trim().match(/^(\d{1,3}):([0-5]\d)(?::([0-5]\d))?$/);
  if(!match) return null;
  return (+match[1] * 60) + (+match[2]) + ((+(match[3] || 0)) >= 30 ? 1 : 0);
}

function pdfClockTo24(value){
  const cleaned = String(value || "").replace(/\s+/g," ").trim();
  if(!cleaned) return "";
  // First handle PDF text such as "7:00:00 PM", then normalize to HH:MM.
  return normalizeTimeInput(cleaned);
}

function normalizeEmployeeKey(value){
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g,"")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g," ")
    .trim()
    .replace(/\s+/g," ");
}

function importAttendancePDF(event){
  const file = event.target.files && event.target.files[0];
  if(!file) return;

  if(!window.pdfjsLib){
    alert("PDF reader could not load. Check your internet connection and try again.");
    event.target.value = "";
    return;
  }

  pdfjsLib.GlobalWorkerOptions.workerSrc =
    "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";

  const reader = new FileReader();

  reader.onload = async function(){
    try{
      const pdf = await pdfjsLib.getDocument({data:new Uint8Array(reader.result)}).promise;
      const extracted = [];
      let pageDates = [];
      const employeeCounts = {};
      const employeeNamesInPdf = new Set();
      let reconciledEntries = 0;
      const reconciliationErrors = [];

      for(let pageNo = 1; pageNo <= pdf.numPages; pageNo++){
        const page = await pdf.getPage(pageNo);
        const viewport = page.getViewport({scale:1});
        const content = await page.getTextContent();

        const items = content.items
          .filter(item => item.str && item.str.trim())
          .map(item => ({
            text:item.str.trim(),
            x:item.transform[4],
            y:viewport.height - item.transform[5] - (item.height || 0),
            width:item.width || 0
          }));

        // Read date headings from the PDF; the current report has 14 days.
        // Column-header Y coordinates vary slightly between PDF generators, so
        // use a generous band rather than an exact 59-62 point window.
        const headerItems = items
          .filter(item => item.y >= 50 && item.y <= 75 && item.x > 75)
          .sort((a,b)=>a.x-b.x);

        const headerText = headerItems
          .filter(item => item.y >= 50 && item.y <= 61)
          .map(item=>item.text).join(" ");
        const dateMatches = [...headerText.matchAll(
          /(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2}),\s+(\d{4})/gi
        )];

        const dates = dateMatches.map(match=>{
          const month = String(new Date(`${match[1]} 1, ${match[3]}`).getMonth()+1).padStart(2,"0");
          return `${match[3]}-${month}-${String(match[2]).padStart(2,"0")}`;
        });

        if(!dates.length){
          throw new Error("Could not read the daily date headings. Please use the team-summary DTR PDF format.");
        }

        // PDF.js may return a header as "TIME IN" in one text item or as
        // separate "TIME" and "IN" items. Normalize both representations.
        const columnHeaders = items
          .filter(item => item.y >= 50 && item.y <= 75 && item.x > 70 && item.x < 720)
          .sort((a,b)=>a.x-b.x);

        const labelStartX = (headers, label, minX=-Infinity) => {
          const wanted = label.toUpperCase();
          for(let i=0; i<headers.length; i++){
            const current = headers[i];
            const currentText = current.text.toUpperCase().replace(/\s+/g," ").trim();
            if(current.x >= minX && currentText === wanted) return current.x;

            const next = headers[i+1];
            if(next && current.x >= minX &&
               currentText === wanted.split(" ")[0] &&
               next.text.toUpperCase().trim() === wanted.split(" ")[1] &&
               Math.abs(current.y-next.y) < 1.5){
              return current.x;
            }
          }
          return null;
        };

        const timeInHeaders = [];
        for(let i=0; i<columnHeaders.length; i++){
          const x = labelStartX(columnHeaders.slice(i), "TIME IN");
          if(x !== null && !timeInHeaders.some(h=>Math.abs(h.x-x)<2)){
            timeInHeaders.push({x, y:columnHeaders[i].y});
          }
        }
        timeInHeaders.sort((a,b)=>a.x-b.x);

        if(timeInHeaders.length !== dates.length){
          throw new Error(
            `PDF layout check failed: found ${dates.length} date headings but ${timeInHeaders.length} TIME IN columns. No records were imported.`
          );
        }

        const dailyColumns = timeInHeaders.map((timeInHeader, dayIndex)=>{
          const nextStart = timeInHeaders[dayIndex+1]?.x ?? 716.0; // stop before weekly summary columns
          const groupHeaders = columnHeaders.filter(
            item => item.x >= timeInHeader.x && item.x < nextStart
          );

          const findHeaderX = label =>
            labelStartX(groupHeaders, label, timeInHeader.x);

          const timeOutX = findHeaderX("TIME OUT");
          const lateX = findHeaderX("LATE");
          const breakX = findHeaderX("BREAK");
          const idleX = findHeaderX("IDLE");
          const totalX = findHeaderX("TOTAL");

          if([timeOutX,lateX,breakX,idleX,totalX].some(x=>x===null)){
            throw new Error(`Could not identify all attendance columns for ${dates[dayIndex]}. No records were imported.`);
          }

          const starts = [
            ["timeIn",timeInHeader.x],
            ["timeOut",timeOutX],
            ["late",lateX],
            ["break",breakX],
            ["idle",idleX],
            ["total",totalX]
          ];

          const ranges = {};
          starts.forEach(([field,x],i)=>{
            const nextX = starts[i+1]?.[1] ?? nextStart;
            ranges[field] = [Math.max(0,x-1.5),nextX-1.5];
          });

          return ranges;
        });

        // Employee names are printed on the left side of each attendance row.
        const nameItems = items
          .filter(item => item.x < 66 && item.y >= 60 && item.y < viewport.height - 30)
          .sort((a,b)=>a.y-b.y || a.x-b.x);

        const nameRows = [];
        nameItems.forEach(item=>{
          const existing = nameRows.find(row => Math.abs(row.y-item.y) < 0.55);
          if(existing) existing.parts.push(item);
          else nameRows.push({y:item.y,parts:[item]});
        });

        for(const nameRow of nameRows){
          const employeeName = nameRow.parts
            .sort((a,b)=>a.x-b.x)
            .map(p=>p.text)
            .join(" ")
            .replace(/\s+/g," ")
            .trim();

          if(!employeeName ||
             /^(AGENT|CUT OFF|WEEKLY TOTAL)$/i.test(employeeName) ||
             /^(January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2}[-–]\d{1,2},?\s+\d{4}$/i.test(employeeName)){
            continue;
          }

          employeeNamesInPdf.add(employeeName);

          // Include the first time-in fragments (x≈71) and all daily columns,
          // but exclude the weekly summary columns at the far right.
          const rowItems = items.filter(item =>
            item.x >= 69.5 &&
            item.x < 744.0 && // include weekly summary fields for reconciliation; daily ranges remain separate
            Math.abs(item.y-nameRow.y) < 1.0
          );

          if(!rowItems.length) continue;

          const readField = (day, field) => {
            const [from,to] = dailyColumns[day][field];
            return rowItems
              .filter(item => item.x >= from && item.x < to)
              .sort((a,b)=>a.x-b.x)
              .map(item=>item.text)
              .join(" ")
              .replace(/\s+/g," ")
              .trim();
          };

          const dailyEntries = [];
          const missingTotalCandidates = [];

          for(let day=0; day<dates.length; day++){
            const totalText = readField(day,"total");
            const totalMinutes = pdfDurationToMinutes(totalText);
            const timeIn = pdfClockTo24(readField(day,"timeIn"));
            const timeOut = pdfClockTo24(readField(day,"timeOut"));

            if(totalMinutes === null || totalMinutes <= 0){
              if(timeIn && timeOut){
                missingTotalCandidates.push({
                  name:employeeName,
                  date:dates[day],
                  timeIn,
                  timeOut,
                  minutes:null,
                  hours:0,
                  late:pdfDurationToMinutes(readField(day,"late")) || 0,
                  break:pdfDurationToMinutes(readField(day,"break")) || 0,
                  mia:pdfDurationToMinutes(readField(day,"idle")) || 0,
                  salary:0,
                  dollar:0
                });
              }
              continue;
            }

            if(!timeIn || !timeOut){
              employeeCounts[employeeName] = employeeCounts[employeeName] || {records:0,warnings:0};
              employeeCounts[employeeName].warnings++;
              reconciliationErrors.push(
                `${employeeName} (${dates[day]}): daily total ${totalText} was found but Time In/Time Out could not be read`
              );
              continue;
            }

            dailyEntries.push({
              name:employeeName,
              date:dates[day],
              minutes:totalMinutes,
              hours:totalMinutes/60,
              late:pdfDurationToMinutes(readField(day,"late")) || 0,
              break:pdfDurationToMinutes(readField(day,"break")) || 0,
              mia:pdfDurationToMinutes(readField(day,"idle")) || 0,
              salary:0,
              dollar:0,
              timeIn,
              timeOut
            });
          }

          // Read the independent weekly total at the far right of the PDF.
          const weeklyTotalText = rowItems
            .filter(item => item.x >= 733 && item.x < 742)
            .sort((a,b)=>a.x-b.x)
            .map(item=>item.text)
            .join(" ")
            .replace(/\s+/g," ")
            .trim();
          const weeklyTotalMinutes = pdfDurationToMinutes(weeklyTotalText);
          const extractedDailyMinutes = dailyEntries.reduce((sum,item)=>sum+item.minutes,0);

          if(weeklyTotalMinutes !== null && extractedDailyMinutes !== weeklyTotalMinutes){
            const difference = weeklyTotalMinutes - extractedDailyMinutes;

            if(difference > 0 && missingTotalCandidates.length === 1){
              const repaired = missingTotalCandidates[0];
              repaired.minutes = difference;
              repaired.hours = difference/60;
              dailyEntries.push(repaired);
              reconciledEntries++;
            }else{
              reconciliationErrors.push(
                `${employeeName}: PDF weekly total ${weeklyTotalText || "unreadable"} does not match extracted daily total ${Math.floor(extractedDailyMinutes/60)}:${String(extractedDailyMinutes%60).padStart(2,"0")}`
              );
            }
          }

          dailyEntries.forEach(item=>{
            extracted.push(item);
            employeeCounts[employeeName] = employeeCounts[employeeName] || {records:0,warnings:0};
            employeeCounts[employeeName].records++;
          });
        }

        pageDates = dates;
      }

      if(reconciliationErrors.length){
        throw new Error(
          "Attendance totals did not reconcile with the PDF weekly totals. No records were imported.\\n\\n" +
          reconciliationErrors.slice(0,12).join("\n") +
          (reconciliationErrors.length > 12 ? `\n...and ${reconciliationErrors.length-12} more issue(s).` : "")
        );
      }

      if(!extracted.length){
        throw new Error("No complete attendance entries were detected. The PDF may have a different layout or be image-only.");
      }

      // Match employee names without being tripped up by accents or punctuation.
      const employeeMap = new Map(
        employees.map(emp=>[normalizeEmployeeKey(emp.name),emp])
      );

      const matched = [];
      const unknown = new Set();

      extracted.forEach(item=>{
        const emp = employeeMap.get(normalizeEmployeeKey(item.name));
        if(!emp){
          unknown.add(item.name);
          return;
        }

        // Use the payroll employee's saved spelling as the canonical name.
        item.name = emp.name;
        item.salary = (item.minutes/60 * (+emp.rate || 0)).toFixed(2);
        item.dollar = (item.minutes/60 * (+emp.dollarRate || 0)).toFixed(2);
        matched.push(item);
      });

      // Existing employee/date pairs are UPDATED, not silently discarded.
      // This lets a corrected PDF replace previously imported attendance values
      // without creating duplicate records.
      const existingIndex = new Map();
      data.forEach((record,index)=>{
        const key = `${normalizeEmployeeKey(record.name)}|${record.date}`;
        if(!existingIndex.has(key)) existingIndex.set(key,index);
      });

      const updates = [];
      const additions = [];
      const seenInFile = new Set();

      matched.forEach(item=>{
        const key = `${normalizeEmployeeKey(item.name)}|${item.date}`;
        if(seenInFile.has(key)) return;
        seenInFile.add(key);

        if(existingIndex.has(key)){
          updates.push({index:existingIndex.get(key),item});
        }else{
          additions.push(item);
        }
      });

      const dateRange = pageDates.length
        ? `${pageDates[0]} to ${pageDates[pageDates.length-1]}`
        : "dates found in PDF";

      const countLines = Object.entries(employeeCounts)
        .map(([name,count]) =>
          `${name}: ${count.records} day(s)${count.warnings ? `, ${count.warnings} incomplete` : ""}`
        );

      const preview =
        `PDF attendance detected.\n`+
        `Date columns: ${dateRange}\n`+
        `Employees detected: ${employeeNamesInPdf.size}\n`+
        `Complete attendance entries: ${extracted.length}\n`+
        `New records to add: ${additions.length}\n`+
        `Existing records to update: ${updates.length}\n`+
        `Employees not found in payroll list: ${unknown.size}\n`+
        `Daily entries recovered using PDF weekly totals: ${reconciledEntries}\n`+
        (countLines.length ? `\nRecords per employee:\n${countLines.join("\n")}\n` : "")+
        (unknown.size ? `\nUnmatched names:\n${[...unknown].slice(0,15).join("\n")}\n` : "")+
        `\nContinue? Existing matching records will be replaced with the PDF values.`;

      if(!additions.length && !updates.length){
        alert(preview + "\n\nThere are no matched records to import.");
        return;
      }

      if(!confirm(preview)) return;

      // Replace existing records from highest index down, then add genuinely new rows.
      updates.sort((a,b)=>b.index-a.index).forEach(({index,item})=>{
        data[index] = item;
      });
      additions.reverse().forEach(item=>data.unshift(item));

      saveAll();
      render();

      alert(
        `PDF import completed.\nAdded: ${additions.length}\nUpdated: ${updates.length}`+
        (unknown.size ? `\nUnmatched employees: ${unknown.size}.` : "")
      );
    }catch(err){
      console.error("PDF attendance import error:",err);
      alert("PDF import failed: " + err.message);
    }finally{
      event.target.value = "";
    }
  };

  reader.onerror = ()=>{
    alert("Unable to read the selected PDF file.");
    event.target.value = "";
  };

  reader.readAsArrayBuffer(file);
}

function csvEscape(value){
  const s=String(value ?? "");
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g,'""')}"` : s;
}

function exportMonthlyCSV(){
  if(data.length===0){ alert("No records available"); return; }
  const latestDate=data.map(d=>d.date).filter(Boolean).sort().at(-1);
  if(!latestDate){ alert("No valid dated records available"); return; }
  const targetMonth=latestDate.slice(0,7), grouped={};

  data.forEach(d=>{
    if(!d.date || d.date.slice(0,7)!==targetMonth) return;
    const key=`${d.name}__${targetMonth}`;
    if(!grouped[key]) grouped[key]={name:d.name,month:targetMonth,minutes:0,late:0,break:0,mia:0,salary:0,dollar:0,cutoffs:new Set()};
    grouped[key].minutes += +(d.minutes||0);
    grouped[key].late += +(d.late||0);
    grouped[key].break += +(d.break||0);
    grouped[key].mia += +(d.mia||0);
    grouped[key].salary += +(d.salary||0);
    grouped[key].dollar += +(d.dollar||0);
    grouped[key].cutoffs.add(getCutoff(d.date));
  });

  const rows=Object.values(grouped);
  if(!rows.length){ alert("No monthly records found"); return; }

  let csv="Employee,Month,Hours,Peso Pay,Dollar Pay,Incentive,Total Pay\n";
  rows.sort((a,b)=>a.name.localeCompare(b.name)).forEach(g=>{
    const emp=employees.find(e=>e.name===g.name);
    const incentive=[...g.cutoffs].reduce((sum,cutoff)=>sum+getWeeklyIncentive(g.name,cutoff),0);
    const basePay=emp && +emp.dollarRate>0 ? g.dollar : g.salary;
    const hoursFormatted=`${Math.floor(g.minutes/60)}:${String(Math.round(g.minutes%60)).padStart(2,'0')}`;
    const pesoPay=emp && +emp.rate>0 ? g.salary.toFixed(2) : "";
    const dollarPay=emp && +emp.dollarRate>0 ? g.dollar.toFixed(2) : "";
    csv += [g.name,g.month,hoursFormatted,pesoPay,dollarPay,incentive.toFixed(2),(basePay+incentive).toFixed(2)].map(csvEscape).join(",")+"\n";
  });

  const a=document.createElement("a");
  a.href=URL.createObjectURL(new Blob(["\uFEFF"+csv],{type:"text/csv;charset=utf-8;"}));
  a.download=`${targetMonth}_monthly.csv`;
  a.click();
}

/* ================= DOWNLOAD PNG  ================= */

function downloadPayslipPNG(){

  const element = document.getElementById("payslipContent");
  const footer = element.querySelector(".payslip-footer");

  // 🔥 Apply export layout
  element.classList.add("export-mode");

  // 🔥 Hide buttons
  if(footer) footer.style.display = "none";

  let name = currentPayslip?.name || "Employee";
  let cutoff = currentPayslip?.cutoff || "cutoff";

  name = name.replace(/[^a-zA-Z0-9]/g,"_");
  cutoff = cutoff.replace(/\s+/g,"");

  let filename = `${name}_outgrowsolutions.co_${cutoff}.png`;

  html2canvas(element,{
    scale: 2,
    useCORS: true
  }).then(canvas=>{

    let link=document.createElement("a");
    link.download = filename;
    link.href = canvas.toDataURL("image/png");
    link.click();

  }).catch(err => {
    console.error("Payslip PNG export failed:", err);
    alert("Unable to save the payslip PNG.");
  }).finally(() => {
    element.classList.remove("export-mode");
    if(footer) footer.style.display = "";
  });
}

function updateWeeklyIncentive(name, cutoff, value){
  const numeric=Math.max(0, Number(value)||0);
  weeklyIncentives[incentiveKey(name, cutoff)] = numeric;
  localStorage.setItem("weeklyIncentives", JSON.stringify(weeklyIncentives));
  render();
}

/* ================= RENDER ================= */

function render(){

  updateCutoffStatus();
  tbody.innerHTML = "";
  summaryBody.innerHTML = "";
  monthlyBody.innerHTML = "";

  let weekly = {};
  let monthly = {};
  let search = searchInput.value.toLowerCase().trim();

  /* ================= RECORDS TABLE ================= */

  data
  .map((item,index)=>({ item,index }))
  .filter(row=>{
    // Show attendance records only inside the manually selected cutoff range.
    if(!recordIsInCutoff(row.item)) return false;
    if(search && !row.item.name.toLowerCase().includes(search)) return false;
    return true;
  })
  .forEach(row=>{

    let d = row.item;
    let i = row.index;

    tbody.innerHTML += `
      <tr>
        <td>${d.name}</td>
        <td>${d.date}</td>
        <td>${formatDuration(d.minutes)}</td>
        <td>${d.late} min</td>
        <td>${d.break} min</td>
        <td>${d.mia} min</td>
        <td>${(+d.salary || 0) > 0 ? '₱' + (+d.salary).toFixed(2) : '-'}</td>
        <td>${(+d.dollar || 0) > 0 ? '$' + (+d.dollar).toFixed(2) : '-'}</td>
        <td>
          <button onclick="openEdit(${i})">Edit</button>
          <button onclick="if(confirm('Delete?')){data.splice(${i},1);saveAll();render();}">
            Delete
          </button>
        </td>
      </tr>
    `;
  });

  if(!activeCutoff.from || !activeCutoff.to){
    tbody.innerHTML = '<tr><td colspan="9" style="text-align:center;color:#6e6e73;">Set a cutoff date to view attendance records.</td></tr>';
  } else if(!data.some(d => recordIsInCutoff(d) && (!search || d.name.toLowerCase().includes(search)))){
    tbody.innerHTML = '<tr><td colspan="9" style="text-align:center;color:#6e6e73;">No attendance records found for the selected cutoff period.</td></tr>';
  }

  /* ================= SUMMARY + MONTHLY ================= */

  data.forEach(d=>{

    if(search && !d.name.toLowerCase().includes(search)) return;
    if(!recordIsInCutoff(d)) return;

    let wk = d.name + cutoffLabel();

    if(!weekly[wk]){
      weekly[wk] = {
        name:d.name,
        cutoff:cutoffLabel(),
        minutes:0,
        late:0,
        break:0,
        mia:0,
        salary:0,
        dollar:0
      };
    }

    weekly[wk].minutes += +(d.minutes || 0);
    weekly[wk].late += +(d.late || 0);
    weekly[wk].break += +(d.break || 0);
    weekly[wk].mia += +(d.mia || 0);
    weekly[wk].salary += +(d.salary || 0);
    weekly[wk].dollar += +(d.dollar || 0);

    let mk = d.name + d.date.slice(0,7);

    if(!monthly[mk]){
      monthly[mk] = {
        name:d.name,
        month:d.date.slice(0,7),
        minutes:0,
        late:0,
        break:0,
        mia:0,
        salary:0,
        dollar:0
      };
    }

    monthly[mk].minutes += +(d.minutes || 0);
    monthly[mk].late += +(d.late || 0);
    monthly[mk].break += +(d.break || 0);
    monthly[mk].mia += +(d.mia || 0);
    monthly[mk].salary += +(d.salary || 0);
    monthly[mk].dollar += +(d.dollar || 0);

  });

  /* ================= WEEKLY TABLE ================= */

  Object.values(weekly).forEach(w=>{
    const emp = employees.find(e => e.name === w.name);
    const incentive = getWeeklyIncentive(w.name, w.cutoff);
    const isDollar = emp && +emp.dollarRate > 0;
    const basePay = isDollar ? w.dollar : w.salary;
    const totalPay = basePay + incentive;
    const money = value => isDollar ? '$' + value.toFixed(2) : '₱' + value.toFixed(2);
    const nameArg = JSON.stringify(w.name).replace(/</g,"\u003c");
    const cutoffArg = JSON.stringify(w.cutoff);

    summaryBody.innerHTML += `
      <tr>
        <td>${w.name}</td>
        <td>${w.cutoff}</td>
        <td>${formatDuration(w.minutes)}</td>
        <td>${w.late} min</td>
        <td>${w.break} min</td>
        <td>${w.mia} min</td>
        <td>${w.salary > 0 ? '₱' + w.salary.toFixed(2) : '-'}</td>
        <td>${w.dollar > 0 ? '$' + w.dollar.toFixed(2) : '-'}</td>
        <td style="min-width:150px;">
          <input type="number" min="0" step="0.01"
            value="${incentive ? incentive.toFixed(2) : ''}"
            placeholder="0.00"
            title="Weekly incentive"
            onchange='updateWeeklyIncentive(${nameArg},${cutoffArg},this.value)'
            onkeydown="if(event.key==='Enter'){this.blur();}">
        </td>
        <td><strong>${money(totalPay)}</strong></td>
        <td>
          <button onclick='openPayslipRange(${nameArg},${cutoffArg})'>Payslip</button>
        </td>
      </tr>`;
  });

  /* ================= MONTHLY TABLE ================= */

  Object.values(monthly).forEach(m=>{
    const emp = employees.find(e => e.name === m.name);
    const hasSelectedCutoffRecords = data.some(d =>
      d.name === m.name && d.date.slice(0,7) === m.month && recordIsInCutoff(d)
    );
    const incentive = hasSelectedCutoffRecords && cutoffLabel()
      ? getWeeklyIncentive(m.name, cutoffLabel()) : 0;
    const isDollar = emp && +emp.dollarRate > 0;
    const basePay = isDollar ? m.dollar : m.salary;
    const totalPay = basePay + incentive;
    const money = value => isDollar ? '$' + value.toFixed(2) : '₱' + value.toFixed(2);

    monthlyBody.innerHTML += `
      <tr>
        <td>${m.name}</td>
        <td>${m.month}</td>
        <td>${formatDuration(m.minutes)}</td>
        <td>${m.late} min</td>
        <td>${m.break} min</td>
        <td>${m.mia} min</td>
        <td>${m.salary > 0 ? '₱' + m.salary.toFixed(2) : '-'}</td>
        <td>${m.dollar > 0 ? '$' + m.dollar.toFixed(2) : '-'}</td>
        <td>${incentive > 0 ? money(incentive) : '-'}</td>
        <td><strong>${money(totalPay)}</strong></td>
      </tr>`;
  });

}

/* ================= SMART VALIDATION + ENTER ================= */

function clearErrors(container){
  container.querySelectorAll("input, select").forEach(el=>{
    el.classList.remove("input-error");
  });
}

function validateFields(fields){
  for(let field of fields){
    if(!field.value){
      field.classList.add("input-error");
      field.focus();
      return false;
    }
  }
  return true;
}

document.querySelectorAll("input, select").forEach(el=>{
  el.addEventListener("input", ()=>{
    el.classList.remove("input-error");
  });
});

/* ================= ADD MODAL - ENTER TO SAVE ALL ================= */

document.addEventListener("keydown", function(e){

  // Only run when Enter is pressed
  if(e.key !== "Enter") return;

  // Only run if Add Record modal is currently open
  if(
    typeof addModal !== "undefined" &&
    getComputedStyle(addModal).display === "flex" &&
    e.target.closest("#addModal")
  ){
    e.preventDefault();

    // Prevent accidental double-save
    if(window.isSavingRecords) return;

    // Employee must be selected
    if(!employeeSelect.value){
      employeeSelect.classList.add("input-error");
      employeeSelect.focus();
      return;
    }

    // Save all filled records
    window.isSavingRecords = true;

    try{
      addMultipleRecords();
    }finally{
      // Small delay prevents rapid Enter presses
      setTimeout(() => {
        window.isSavingRecords = false;
      }, 500);
    }
  }

});

document.querySelectorAll("#editModal input").forEach(el=>{
  el.addEventListener("keydown", function(e){
    if(e.key === "Enter"){
      e.preventDefault();

      clearErrors(editModal);

      let requiredFields = [
        editTimeIn,
        editTimeOut
      ];

      if(validateFields(requiredFields)){
        saveEdit();
      }
    }
  });
});

function minutesToHHMM(mins){
  mins = Math.round(mins || 0);
  let h = Math.floor(mins / 60);
  let m = mins % 60;
  return `${h}h ${m}m`;
}

document.addEventListener("keydown", function(e){
  if(e.key === "Escape"){

    const modals = document.querySelectorAll(".modal");

    modals.forEach(modal => {
      if(getComputedStyle(modal).display === "flex"){
        modal.style.display = "none";
      }
    });

  }
});

migrateExistingIncentives();
render();
toggleClearBtn();