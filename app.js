(() => {
  "use strict";

  const SABORES = ["Carne", "Frango", "Toscana", "Carne c/ Toscana", "Frango c/ Toscana", "Misto"];
  const RETIRAR = ["Completo", "Arroz", "Salada", "Puré", "Macarrão", "Farofa"];
  const STATUS_FLOW = ["aguardando", "preparando", "pronto", "entregue"];
  const STATUS_LABEL = {
    aguardando: "Aguardando",
    preparando: "Preparando",
    pronto: "Pronto",
    entregue: "Entregue",
  };
  const CONSUMO_LABEL = {
    local: "No local",
    levar: "Levar",
  };

  const STORAGE_ORDERS = "comanda_orders_v1";
  const STORAGE_TICKET = "comanda_last_ticket_v1";

  const $ = (sel) => document.querySelector(sel);

  const orderList = $("#order-list");
  const emptyState = $("#empty-state");
  const counters = $("#counters");
  const dialog = $("#order-dialog");
  const dialogTitle = $("#dialog-title");
  const form = $("#order-form");
  const saveBtn = $("#btn-save");
  const saboresBox = $("#f-sabores");
  const retirarBox = $("#f-retirar");
  const consumoBox = $("#f-consumo");
  const pagoBox = $("#f-pago");
  const nameInput = $("#f-name");

  let orders = loadOrders();
  let lastTicket = loadTicketCounter();
  let editingOrderId = null;

  function loadOrders() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_ORDERS)) || [];
    } catch {
      return [];
    }
  }

  function saveOrders() {
    localStorage.setItem(STORAGE_ORDERS, JSON.stringify(orders));
  }

  function loadTicketCounter() {
    return parseInt(localStorage.getItem(STORAGE_TICKET) || "0", 10);
  }

  function saveTicketCounter() {
    localStorage.setItem(STORAGE_TICKET, String(lastTicket));
  }

  function nextTicketNumber() {
    lastTicket += 1;
    saveTicketCounter();
    return lastTicket;
  }

  // ---------- Form: build chip pickers ----------

  function buildChips(container, options, { withQty } = {}) {
    container.innerHTML = "";
    options.forEach((label) => {
      const chip = document.createElement("label");
      chip.className = "chip";
      chip.dataset.value = label;

      const input = document.createElement("input");
      input.type = "checkbox";
      input.value = label;

      const text = document.createElement("span");
      text.textContent = label;

      chip.appendChild(input);
      chip.appendChild(text);

      if (withQty) {
        const stepper = document.createElement("span");
        stepper.className = "qty-stepper";
        stepper.innerHTML = `<button type="button" data-dir="-1">−</button><span class="qty-val">1</span><button type="button" data-dir="1">+</button>`;
        chip.appendChild(stepper);

        stepper.querySelectorAll("button").forEach((btn) => {
          btn.addEventListener("click", (e) => {
            e.preventDefault();
            e.stopPropagation();
            const valEl = stepper.querySelector(".qty-val");
            let val = parseInt(valEl.textContent, 10);
            const dir = parseInt(btn.dataset.dir, 10);
            val = Math.min(20, Math.max(0, val + dir));
            valEl.textContent = String(val);
            if (val === 0) {
              input.checked = false;
              chip.classList.remove("checked");
            }
          });
        });
      }

      input.addEventListener("change", () => {
        chip.classList.toggle("checked", input.checked);
        if (withQty) {
          const valEl = chip.querySelector(".qty-val");
          if (input.checked && valEl.textContent === "0") valEl.textContent = "1";
        }
      });

      container.appendChild(chip);
    });
  }

  buildChips(saboresBox, SABORES, { withQty: true });
  buildChips(retirarBox, RETIRAR, {});

  function wireSegmented(box) {
    box.querySelectorAll(".seg-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        box.querySelectorAll(".seg-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
      });
    });
  }

  wireSegmented(pagoBox);
  wireSegmented(consumoBox);

  function resetForm() {
    form.reset();
    saboresBox.querySelectorAll(".chip").forEach((chip) => {
      chip.classList.remove("checked");
      chip.querySelector(".qty-val").textContent = "1";
    });
    retirarBox.querySelectorAll(".chip").forEach((chip) => chip.classList.remove("checked"));
    pagoBox.querySelectorAll(".seg-btn").forEach((b) => b.classList.remove("active"));
    pagoBox.querySelector('[data-value="nao"]').classList.add("active");
    consumoBox.querySelectorAll(".seg-btn").forEach((b) => b.classList.remove("active"));
    consumoBox.querySelector('[data-value="levar"]').classList.add("active");
  }

  function openNewOrderDialog() {
    editingOrderId = null;
    resetForm();
    dialogTitle.textContent = "Novo pedido";
    saveBtn.textContent = "Adicionar à fila";
    dialog.showModal();
    nameInput.focus();
  }

  function openEditOrderDialog(id) {
    const order = orders.find((o) => o.id === id);
    if (!order) return;

    editingOrderId = id;
    resetForm();
    nameInput.value = order.name;

    order.sabores.forEach((s) => {
      const chip = saboresBox.querySelector(`.chip[data-value="${CSS.escape(s.name)}"]`);
      if (!chip) return;
      chip.querySelector("input").checked = true;
      chip.classList.add("checked");
      chip.querySelector(".qty-val").textContent = String(s.qty);
    });

    order.retirar.forEach((r) => {
      const chip = retirarBox.querySelector(`.chip[data-value="${CSS.escape(r)}"]`);
      if (!chip) return;
      chip.querySelector("input").checked = true;
      chip.classList.add("checked");
    });

    pagoBox.querySelectorAll(".seg-btn").forEach((b) => b.classList.remove("active"));
    pagoBox.querySelector(`[data-value="${order.pago ? "sim" : "nao"}"]`).classList.add("active");

    consumoBox.querySelectorAll(".seg-btn").forEach((b) => b.classList.remove("active"));
    consumoBox.querySelector(`[data-value="${order.consumo}"]`).classList.add("active");

    dialogTitle.textContent = `Editar pedido #${order.ticketNumber}`;
    saveBtn.textContent = "Salvar alterações";
    dialog.showModal();
    nameInput.focus();
  }

  $("#btn-add").addEventListener("click", openNewOrderDialog);

  $("#btn-cancel").addEventListener("click", () => dialog.close());

  form.addEventListener("submit", (e) => {
    const name = nameInput.value.trim();
    if (!name) return;

    const sabores = [];
    saboresBox.querySelectorAll(".chip.checked").forEach((chip) => {
      sabores.push({
        name: chip.dataset.value,
        qty: parseInt(chip.querySelector(".qty-val").textContent, 10),
      });
    });

    const retirar = [];
    retirarBox.querySelectorAll(".chip.checked").forEach((chip) => retirar.push(chip.dataset.value));

    const pago = pagoBox.querySelector(".seg-btn.active").dataset.value === "sim";
    const consumo = consumoBox.querySelector(".seg-btn.active").dataset.value;

    if (editingOrderId) {
      const order = orders.find((o) => o.id === editingOrderId);
      if (order) {
        order.name = name;
        order.sabores = sabores;
        order.retirar = retirar;
        order.pago = pago;
        order.consumo = consumo;
      }
    } else {
      orders.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        ticketNumber: nextTicketNumber(),
        name,
        sabores,
        retirar,
        pago,
        consumo,
        status: "aguardando",
        createdAt: Date.now(),
      });
    }

    editingOrderId = null;
    saveOrders();
    render();
    dialog.close();
  });

  // ---------- Rendering ----------

  function formatSabores(sabores) {
    if (!sabores.length) return "—";
    return sabores.map((s) => (s.qty > 1 ? `${s.qty}x ${s.name}` : s.name)).join(", ");
  }

  function formatRetirar(retirar) {
    return retirar.length ? retirar.join(", ") : "—";
  }

  function formatTime(ts) {
    return new Date(ts).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  }

  function render() {
    orderList.innerHTML = "";

    const sorted = [...orders].sort((a, b) => {
      const aDone = a.status === "entregue";
      const bDone = b.status === "entregue";
      if (aDone !== bDone) return aDone ? 1 : -1;
      return a.ticketNumber - b.ticketNumber;
    });

    emptyState.hidden = sorted.length > 0;

    sorted.forEach((order) => {
      orderList.appendChild(renderCard(order));
    });

    renderCounters();
  }

  function renderCounters() {
    const counts = { aguardando: 0, preparando: 0, pronto: 0, entregue: 0 };
    orders.forEach((o) => counts[o.status]++);
    counters.innerHTML = `
      <span>Aguardando <b>${counts.aguardando}</b></span>
      <span>Preparando <b>${counts.preparando}</b></span>
      <span>Prontos <b>${counts.pronto}</b></span>
      <span>Entregues <b>${counts.entregue}</b></span>
    `;
  }

  function renderCard(order) {
    const li = document.createElement("li");
    li.className = "order-card";
    li.dataset.status = order.status;

    li.innerHTML = `
      <div class="order-card-top">
        <div style="display:flex; align-items:center; gap:10px;">
          <span class="order-id">#${order.ticketNumber}</span>
          <div>
            <div class="order-name">${escapeHtml(order.name)}</div>
            <div class="order-time">${formatTime(order.createdAt)}</div>
          </div>
        </div>
        <span class="badge ${order.pago ? "badge-pago-sim" : "badge-pago-nao"}" data-role="pago">
          Pago: ${order.pago ? "Sim" : "Não"}
        </span>
      </div>
      <div class="order-details">
        <div><b>Sabor:</b> ${escapeHtml(formatSabores(order.sabores))}</div>
        <div><b>Acompanhamentos:</b> ${escapeHtml(formatRetirar(order.retirar))}</div>
        <div><b>Consumo:</b> ${escapeHtml(CONSUMO_LABEL[order.consumo] || "—")}</div>
      </div>
      <div class="order-card-actions">
        <button class="status-btn" data-status="${order.status}" data-role="status">
          ${STATUS_LABEL[order.status]} ▸
        </button>
        <button class="btn-icon" data-role="edit" title="Editar pedido">✏️</button>
        <button class="btn-icon" data-role="print" title="Imprimir comanda">🖨️</button>
        <button class="btn-icon" data-role="delete" title="Remover pedido">🗑️</button>
      </div>
    `;

    li.querySelector('[data-role="status"]').addEventListener("click", () => cycleStatus(order.id));
    li.querySelector('[data-role="pago"]').addEventListener("click", () => togglePago(order.id));
    li.querySelector('[data-role="edit"]').addEventListener("click", () => openEditOrderDialog(order.id));
    li.querySelector('[data-role="print"]').addEventListener("click", () => printOrder(order.id));
    li.querySelector('[data-role="delete"]').addEventListener("click", () => deleteOrder(order.id));

    return li;
  }

  function escapeHtml(str) {
    const div = document.createElement("div");
    div.textContent = str;
    return div.innerHTML;
  }

  function cycleStatus(id) {
    const order = orders.find((o) => o.id === id);
    if (!order) return;
    const idx = STATUS_FLOW.indexOf(order.status);
    order.status = STATUS_FLOW[(idx + 1) % STATUS_FLOW.length];
    saveOrders();
    render();
  }

  function togglePago(id) {
    const order = orders.find((o) => o.id === id);
    if (!order) return;
    order.pago = !order.pago;
    saveOrders();
    render();
  }

  function deleteOrder(id) {
    const order = orders.find((o) => o.id === id);
    if (!order) return;
    if (!confirm(`Remover o pedido #${order.ticketNumber} (${order.name})?`)) return;
    orders = orders.filter((o) => o.id !== id);
    saveOrders();
    render();
  }

  // ---------- Printing ----------

  function printOrder(id) {
    const order = orders.find((o) => o.id === id);
    if (!order) return;

    const sabItems = order.sabores.length
      ? order.sabores.map((s) => `<li>${escapeHtml(s.name)}${s.qty > 1 ? ` (x${s.qty})` : ""}</li>`).join("")
      : "<li>—</li>";
    const retItems = order.retirar.length
      ? order.retirar.map((r) => `<li>${escapeHtml(r)}</li>`).join("")
      : "<li>—</li>";

    $("#print-area").innerHTML = `
      <div class="ticket">
        <span class="tnum">Nº ${order.ticketNumber}</span>
        <h2>🔥 Delícias da Kaka - Churrasquinho do 10</h2>
        <div class="sub">Sabor e qualidade em cada espetinho!</div>
        <hr>
        <div class="row"><b>Cliente:</b> <span>${escapeHtml(order.name)}</span></div>
        <div class="row"><b>Sabor:</b></div>
        <ul>${sabItems}</ul>
        <div class="row"><b>Acompanhamentos:</b></div>
        <ul>${retItems}</ul>
        <div class="row"><b>Consumo:</b> <span>${escapeHtml(CONSUMO_LABEL[order.consumo] || "—")}</span></div>
        <hr>
        <span class="pago-box">PAGO: ${order.pago ? "SIM" : "NÃO"}</span>
      </div>
    `;

    window.print();
  }

  // ---------- New day ----------

  $("#btn-new-day").addEventListener("click", () => {
    if (orders.length === 0) {
      if (!confirm("Zerar a numeração dos pedidos para começar um novo dia?")) return;
    } else if (!confirm(`Encerrar o dia? Isso vai apagar os ${orders.length} pedido(s) da fila e reiniciar a numeração.`)) {
      return;
    }
    orders = [];
    lastTicket = 0;
    saveOrders();
    saveTicketCounter();
    render();
  });

  // ---------- PWA ----------

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("sw.js").catch(() => {});
    });
  }

  render();
})();
