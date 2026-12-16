(function () {
  'use strict';

  var STORAGE_KEY = 'canteen_bill_splitter_v1';
  var PALETTE = [
    '#d95d39',
    '#247a5c',
    '#2b59c3',
    '#8b5cf6',
    '#b45309',
    '#0e7490',
    '#be185d',
    '#4d7c0f'
  ];

  var state = null;
  var newItemAssigneeIds = [];
  var editingItemId = null;
  var toastTimer = null;

  // DOM References
  var el = {
    billTitle: document.getElementById('bill-title'),
    currencySelect: document.getElementById('currency-select'),
    paidBySelect: document.getElementById('paid-by-select'),
    btnLoadSample: document.getElementById('btn-load-sample'),
    btnResetBill: document.getElementById('btn-reset-bill'),

    participantForm: document.getElementById('participant-form'),
    participantInput: document.getElementById('participant-input'),
    participantCount: document.getElementById('participant-count'),
    participantsList: document.getElementById('participants-list'),

    itemForm: document.getElementById('item-form'),
    itemName: document.getElementById('item-name'),
    itemQty: document.getElementById('item-qty'),
    itemPrice: document.getElementById('item-price'),
    itemsCount: document.getElementById('items-count'),
    newItemAssignees: document.getElementById('new-item-assignees'),
    btnAssignAll: document.getElementById('btn-assign-all'),
    btnAssignNone: document.getElementById('btn-assign-none'),
    unassignedBanner: document.getElementById('unassigned-banner'),
    unassignedBannerText: document.getElementById('unassigned-banner-text'),
    itemsList: document.getElementById('items-list'),

    taxLabel: document.getElementById('tax-label'),
    taxMode: document.getElementById('tax-mode'),
    taxValue: document.getElementById('tax-value'),
    extrasTotalPill: document.getElementById('extras-total-pill'),
    extraForm: document.getElementById('extra-form'),
    extraName: document.getElementById('extra-name'),
    extraMode: document.getElementById('extra-mode'),
    extraValue: document.getElementById('extra-value'),
    extrasList: document.getElementById('extras-list'),

    thermalReceipt: document.getElementById('thermal-receipt'),
    btnCopyReceipt: document.getElementById('btn-copy-receipt'),
    btnCopyCompact: document.getElementById('btn-copy-compact'),
    btnDownloadPng: document.getElementById('btn-download-png'),
    btnPrint: document.getElementById('btn-print'),
    toast: document.getElementById('toast')
  };

  function uid(prefix) {
    return (prefix || 'id') + '_' + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
  }

  function createEmptyState() {
    return {
      title: 'Canteen Hangout',
      currency: '₹',
      paidById: '',
      participants: [],
      items: [],
      tax: { label: 'GST / Tax', mode: 'percent', value: 5 },
      extras: [],
      createdAt: new Date().toISOString()
    };
  }

  function createSampleState() {
    var p1 = { id: 'p_aarav', name: 'Aarav', color: PALETTE[0] };
    var p2 = { id: 'p_priya', name: 'Priya', color: PALETTE[1] };
    var p3 = { id: 'p_kabir', name: 'Kabir', color: PALETTE[2] };
    var p4 = { id: 'p_meera', name: 'Meera', color: PALETTE[3] };

    return {
      title: 'North Campus Canteen',
      currency: '₹',
      paidById: p1.id,
      participants: [p1, p2, p3, p4],
      items: [
        { id: 'i_1', name: 'Peri Peri Fries (Large)', qty: 1, unitPrice: 160, assigneeIds: [p1.id, p2.id, p3.id, p4.id] },
        { id: 'i_2', name: 'Paneer Tikka Roll', qty: 1, unitPrice: 130, assigneeIds: [p2.id] },
        { id: 'i_3', name: 'Double Masala Maggi', qty: 2, unitPrice: 70, assigneeIds: [p1.id, p3.id] },
        { id: 'i_4', name: 'Cold Coffee', qty: 2, unitPrice: 90, assigneeIds: [p2.id, p4.id] },
        { id: 'i_5', name: 'Masala Chai', qty: 2, unitPrice: 25, assigneeIds: [p1.id, p3.id] }
      ],
      tax: { label: 'GST', mode: 'percent', value: 5 },
      extras: [
        { id: 'e_1', name: 'Packaging & Cutlery', mode: 'flat', value: 24 },
        { id: 'e_2', name: 'Service Tip', mode: 'flat', value: 20 }
      ],
      createdAt: new Date().toISOString()
    };
  }

  function loadState() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          return parsed;
        }
      }
    } catch (err) {
      // Ignore storage read errors in restricted environments
    }
    return createSampleState();
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      // Ignore storage write errors
    }
  }

  function showToast(message) {
    el.toast.textContent = message;
    el.toast.classList.add('visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.toast.classList.remove('visible');
    }, 2400);
  }

  function getInitials(name) {
    var parts = String(name || '').trim().split(/\s+/);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return String(name || '?').slice(0, 2).toUpperCase();
  }

  function formatDateBadge(iso) {
    var d = iso ? new Date(iso) : new Date();
    if (Number.isNaN(d.getTime())) d = new Date();
    return d.toLocaleString(undefined, {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // Sync top controls that shouldn't lose cursor focus on unrelated updates
  function syncSessionControls() {
    if (document.activeElement !== el.billTitle) {
      el.billTitle.value = state.title || '';
    }
    el.currencySelect.value = state.currency || '₹';

    if (document.activeElement !== el.taxLabel) {
      el.taxLabel.value = (state.tax && state.tax.label) || '';
    }
    el.taxMode.value = (state.tax && state.tax.mode) || 'percent';
    if (document.activeElement !== el.taxValue) {
      el.taxValue.value = state.tax && state.tax.value !== undefined ? state.tax.value : 0;
    }

    // Paid By options
    var prevPaidBy = state.paidById || '';
    el.paidBySelect.innerHTML = '<option value="">Not specified</option>';
    state.participants.forEach(function (p) {
      var opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = p.name;
      el.paidBySelect.appendChild(opt);
    });
    el.paidBySelect.value = state.participants.some(function (p) { return p.id === prevPaidBy; })
      ? prevPaidBy
      : '';
  }

  function renderParticipants(bill) {
    var count = state.participants.length;
    el.participantCount.textContent = count === 1 ? '1 person' : count + ' people';

    if (count === 0) {
      el.participantsList.innerHTML = '<div class="empty-state">No friends added yet. Add participants above to start splitting!</div>';
      return;
    }

    var totalsById = {};
    bill.participants.forEach(function (p) {
      totalsById[p.id] = p.totalCents;
    });

    el.participantsList.innerHTML = state.participants.map(function (p) {
      var totalStr = BillSplitter.formatMoney(totalsById[p.id] || 0, bill.currency);
      return (
        '<div class="participant-pill">' +
          '<span class="avatar-dot" style="background:' + escapeHtml(p.color) + '">' + escapeHtml(getInitials(p.name)) + '</span>' +
          '<span>' + escapeHtml(p.name) + '</span>' +
          '<span class="participant-total-tag">' + escapeHtml(totalStr) + '</span>' +
          '<button type="button" class="pill-remove" data-remove-participant="' + escapeHtml(p.id) + '" aria-label="Remove ' + escapeHtml(p.name) + '" title="Remove participant">&times;</button>' +
        '</div>'
      );
    }).join('');
  }

  function renderNewItemAssignees() {
    // Prune stale IDs
    var validSet = {};
    state.participants.forEach(function (p) { validSet[p.id] = true; });
    newItemAssigneeIds = newItemAssigneeIds.filter(function (id) { return validSet[id]; });

    if (state.participants.length === 0) {
      el.newItemAssignees.innerHTML = '<span class="card-hint">Add friends first to assign this item.</span>';
      return;
    }

    el.newItemAssignees.innerHTML = state.participants.map(function (p) {
      var isSelected = newItemAssigneeIds.indexOf(p.id) !== -1;
      return (
        '<button type="button" class="assign-chip' + (isSelected ? ' selected' : '') + '" data-new-assignee="' + escapeHtml(p.id) + '">' +
          '<span class="chip-dot" style="background:' + escapeHtml(p.color) + '"></span>' +
          escapeHtml(p.name) +
        '</button>'
      );
    }).join('');
  }

  function renderItems(bill) {
    var count = bill.items.length;
    el.itemsCount.textContent = count === 1 ? '1 item' : count + ' items';

    if (bill.unassignedItems.length > 0) {
      el.unassignedBanner.classList.remove('hidden');
      el.unassignedBannerText.textContent =
        bill.unassignedItems.length + ' item' + (bill.unassignedItems.length > 1 ? 's are' : ' is') +
        ' unassigned (' + BillSplitter.formatMoney(bill.unassignedSubtotalCents, bill.currency) +
        '). Tap friend chips below to include them in the split.';
    } else {
      el.unassignedBanner.classList.add('hidden');
    }

    if (count === 0) {
      el.itemsList.innerHTML = '<div class="empty-state">No snacks or dishes added yet. Use the form above to add items!</div>';
      return;
    }

    el.itemsList.innerHTML = bill.items.map(function (item) {
      var rawItem = state.items.find(function (it) { return it.id === item.id; });
      var unitPriceNum = rawItem ? rawItem.unitPrice : 0;
      var totalStr = BillSplitter.formatMoney(item.lineTotalCents, bill.currency);
      var isEditing = editingItemId === item.id;

      var splitNote = item.isAssigned
        ? (item.assigneeIds.length === 1
            ? 'Individual (' + escapeHtml(item.assigneeNames[0]) + ')'
            : 'Split ' + item.assigneeIds.length + ' ways (~' + BillSplitter.formatMoney(item.perAssigneeCents, bill.currency) + ' each)')
        : 'Unassigned — select who had this';

      var chipsHtml = state.participants.map(function (p) {
        var active = item.assigneeIds.indexOf(p.id) !== -1;
        return (
          '<button type="button" class="assign-chip' + (active ? ' selected' : '') + '" data-toggle-item="' + escapeHtml(item.id) + '" data-toggle-person="' + escapeHtml(p.id) + '">' +
            '<span class="chip-dot" style="background:' + escapeHtml(p.color) + '"></span>' +
            escapeHtml(p.name) +
          '</button>'
        );
      }).join('');

      var allBtnHtml = state.participants.length > 1
        ? '<button type="button" class="btn-link" data-item-all="' + escapeHtml(item.id) + '">' +
            (item.assigneeIds.length === state.participants.length ? 'Clear' : 'All') +
          '</button>'
        : '';

      var headerHtml;
      if (isEditing) {
        headerHtml =
          '<form class="item-edit-row" data-save-item="' + escapeHtml(item.id) + '">' +
            '<input type="text" name="name" value="' + escapeHtml(item.name) + '" required aria-label="Edit item name" />' +
            '<input type="number" name="qty" min="1" step="1" value="' + item.qty + '" required aria-label="Edit quantity" />' +
            '<input type="number" name="unitPrice" min="0" step="0.01" value="' + unitPriceNum + '" required aria-label="Edit unit price" />' +
            '<button type="submit" class="btn btn-primary" style="height:32px;padding:0 10px;">Save</button>' +
            '<button type="button" class="btn btn-ghost" data-cancel-edit="true" style="height:32px;padding:0 10px;">Cancel</button>' +
          '</form>';
      } else {
        headerHtml =
          '<div class="item-card-top">' +
            '<div class="item-title-block">' +
              '<span class="item-name">' + escapeHtml(item.name) + '</span>' +
              '<span class="item-meta">' + item.qty + ' &times; ' + BillSplitter.formatMoney(item.unitCents, bill.currency) + '</span>' +
            '</div>' +
            '<div class="item-right">' +
              '<span class="item-total">' + escapeHtml(totalStr) + '</span>' +
              '<button type="button" class="icon-btn edit-btn" data-edit-item="' + escapeHtml(item.id) + '" aria-label="Edit item" title="Edit item">&#9998;</button>' +
              '<button type="button" class="icon-btn" data-remove-item="' + escapeHtml(item.id) + '" aria-label="Delete item" title="Delete item">&times;</button>' +
            '</div>' +
          '</div>';
      }

      return (
        '<div class="item-card' + (item.isAssigned ? '' : ' unassigned') + '">' +
          headerHtml +
          '<div class="item-card-bottom">' +
            '<div class="chip-group">' + chipsHtml + allBtnHtml + '</div>' +
            '<span class="item-split-note">' + splitNote + '</span>' +
          '</div>' +
        '</div>'
      );
    }).join('');
  }

  function renderExtras(bill) {
    el.extrasTotalPill.textContent =
      'Tax + Extras: ' + BillSplitter.formatMoney(bill.taxAndExtrasTotalCents, bill.currency);

    if (bill.extras.length === 0) {
      el.extrasList.innerHTML = '<div class="empty-state">No extra charges added (e.g., packaging, service charge, tip).</div>';
      return;
    }

    el.extrasList.innerHTML = bill.extras.map(function (ex) {
      var badge = ex.mode === 'percent' ? ex.value + '% of subtotal' : 'Flat fee';
      return (
        '<div class="extra-row">' +
          '<div class="extra-row-left">' +
            '<strong>' + escapeHtml(ex.name) + '</strong>' +
            '<span class="extra-badge">' + escapeHtml(badge) + '</span>' +
          '</div>' +
          '<div class="extra-row-right">' +
            '<span>' + escapeHtml(BillSplitter.formatMoney(ex.amountCents, bill.currency)) + '</span>' +
            '<button type="button" class="icon-btn" data-remove-extra="' + escapeHtml(ex.id) + '" aria-label="Remove charge" title="Remove charge">&times;</button>' +
          '</div>' +
        '</div>'
      );
    }).join('');
  }

  function renderThermalReceipt(bill) {
    var c = bill.currency;
    var dateStr = formatDateBadge(state.createdAt);

    var itemsHtml = bill.items.length === 0
      ? '<div class="rcpt-sub">No items added yet</div>'
      : bill.items.map(function (item) {
          var label = (item.qty > 1 ? item.qty + 'x ' : '') + item.name;
          var whoText;
          if (!item.isAssigned) {
            whoText = '[UNASSIGNED]';
          } else if (item.assigneeNames.length === bill.participants.length && bill.participants.length > 1) {
            whoText = 'All (' + item.assigneeNames.length + ')';
          } else {
            whoText = item.assigneeNames.join(', ');
          }
          return (
            '<div class="rcpt-item">' +
              '<div class="rcpt-row">' +
                '<span>' + escapeHtml(label) + '</span>' +
                '<span>' + escapeHtml(BillSplitter.formatMoney(item.lineTotalCents, c)) + '</span>' +
              '</div>' +
              '<div class="rcpt-item-who' + (item.isAssigned ? '' : ' unassigned') + '">-&gt; ' + escapeHtml(whoText) + '</div>' +
            '</div>'
          );
        }).join('');

    var taxLabel = bill.tax.mode === 'percent'
      ? bill.tax.label + ' (' + bill.tax.value + '%)'
      : bill.tax.label;

    var extrasHtml = bill.extras.map(function (ex) {
      var lbl = ex.mode === 'percent' ? ex.name + ' (' + ex.value + '%)' : ex.name;
      return (
        '<div class="rcpt-row">' +
          '<span>' + escapeHtml(lbl) + '</span>' +
          '<span>' + escapeHtml(BillSplitter.formatMoney(ex.amountCents, c)) + '</span>' +
        '</div>'
      );
    }).join('');

    var splitHtml = bill.participants.length === 0
      ? '<div class="rcpt-sub">Add participants to view split</div>'
      : bill.participants.map(function (p) {
          var isPayer = bill.paidBy && bill.paidBy.id === p.id;
          var owesHtml = '';
          if (bill.paidBy) {
            owesHtml = isPayer
              ? '<div class="rcpt-owes-note">SETTLED (PAID BILL)</div>'
              : '<div class="rcpt-owes-note">Owes ' + escapeHtml(bill.paidBy.name) + ': ' + escapeHtml(BillSplitter.formatMoney(p.totalCents, c)) + '</div>';
          }
          return (
            '<div class="rcpt-person">' +
              '<div class="rcpt-person-head">' +
                '<span>' + escapeHtml(p.name) + (isPayer ? ' [PAID]' : '') + '</span>' +
                '<span>' + escapeHtml(BillSplitter.formatMoney(p.totalCents, c)) + '</span>' +
              '</div>' +
              '<div class="rcpt-person-detail">' +
                '<span>Items (' + p.items.length + ')</span>' +
                '<span>' + escapeHtml(BillSplitter.formatMoney(p.itemsSubtotalCents, c)) + '</span>' +
              '</div>' +
              '<div class="rcpt-person-detail">' +
                '<span>Tax &amp; Extras (Even)</span>' +
                '<span>' + escapeHtml(BillSplitter.formatMoney(p.taxAndExtrasShareCents, c)) + '</span>' +
              '</div>' +
              owesHtml +
            '</div>'
          );
        }).join('');

    var unassignedRow = bill.unassignedSubtotalCents > 0
      ? '<hr class="rcpt-hr" /><div class="rcpt-row bold" style="color:#b45309;"><span>UNASSIGNED ITEMS</span><span>' +
          escapeHtml(BillSplitter.formatMoney(bill.unassignedSubtotalCents, c)) +
        '</span></div>'
      : '';

    el.thermalReceipt.innerHTML =
      '<div class="rcpt-center">' +
        '<div class="rcpt-store">' + escapeHtml(bill.title) + '</div>' +
        '<div class="rcpt-sub">CANTEEN BILL SPLIT RECEIPT</div>' +
        '<div class="rcpt-sub">' + escapeHtml(dateStr) + '</div>' +
        (bill.paidBy ? '<div class="rcpt-paid-tag">Paid by: ' + escapeHtml(bill.paidBy.name) + '</div>' : '') +
      '</div>' +
      '<hr class="rcpt-dhr" />' +
      '<div class="rcpt-section-title">ITEMS (' + bill.items.length + ')</div>' +
      itemsHtml +
      '<hr class="rcpt-hr" />' +
      '<div class="rcpt-row"><span>Items Subtotal</span><span>' + escapeHtml(BillSplitter.formatMoney(bill.itemsSubtotalCents, c)) + '</span></div>' +
      ((bill.tax.amountCents > 0 || bill.tax.value > 0)
        ? '<div class="rcpt-row"><span>' + escapeHtml(taxLabel) + '</span><span>' + escapeHtml(BillSplitter.formatMoney(bill.tax.amountCents, c)) + '</span></div>'
        : '') +
      extrasHtml +
      '<hr class="rcpt-dhr" />' +
      '<div class="rcpt-row grand"><span>GRAND TOTAL</span><span>' + escapeHtml(BillSplitter.formatMoney(bill.grandTotalCents, c)) + '</span></div>' +
      '<hr class="rcpt-dhr" />' +
      '<div class="rcpt-section-title">PER-PERSON SPLIT (' + bill.participants.length + ')</div>' +
      splitHtml +
      unassignedRow +
      '<hr class="rcpt-dhr" />' +
      '<div class="rcpt-center">' +
        '<div class="rcpt-sub">THANK YOU! SPLIT FAIRLY.</div>' +
        '<div class="rcpt-barcode" aria-hidden="true"></div>' +
      '</div>';
  }

  function renderAll() {
    saveState();
    syncSessionControls();
    var bill = BillSplitter.calculateBill(state);
    renderParticipants(bill);
    renderNewItemAssignees();
    renderItems(bill);
    renderExtras(bill);
    renderThermalReceipt(bill);
  }

  // Clipboard helper with reliable fallback
  function copyTextToClipboard(text, successMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        showToast(successMsg);
      }).catch(function () {
        fallbackCopy(text, successMsg);
      });
    } else {
      fallbackCopy(text, successMsg);
    }
  }

  function fallbackCopy(text, successMsg) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      showToast(successMsg);
    } catch (err) {
      showToast('Unable to copy automatically — please copy from receipt.');
    }
    document.body.removeChild(ta);
  }

  // Render thermal receipt text onto an offscreen canvas and download as PNG
  function downloadReceiptPng() {
    var bill = BillSplitter.calculateBill(state);
    var dateStr = formatDateBadge(state.createdAt);
    var receiptText = BillSplitter.formatThermalReceiptText(bill, dateStr);
    var lines = receiptText.split('\n');

    var fontSize = 15;
    var lineHeight = 22;
    var padX = 28;
    var padY = 30;
    var canvas = document.createElement('canvas');
    var ctx = canvas.getContext('2d');
    var fontSpec = fontSize + 'px "Courier New", Consolas, monospace';
    ctx.font = fontSpec;

    var maxLineWidth = 0;
    lines.forEach(function (ln) {
      var w = ctx.measureText(ln).width;
      if (w > maxLineWidth) maxLineWidth = w;
    });

    canvas.width = Math.ceil(maxLineWidth + padX * 2);
    canvas.height = Math.ceil(lines.length * lineHeight + padY * 2 + 16);

    // Paper background
    ctx.fillStyle = '#fffdf7';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle paper border
    ctx.strokeStyle = '#e5decb';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, canvas.width - 2, canvas.height - 2);

    // Receipt text
    ctx.font = fontSpec;
    ctx.fillStyle = '#1b1e1c';
    ctx.textBaseline = 'top';
    lines.forEach(function (ln, idx) {
      ctx.fillText(ln, padX, padY + idx * lineHeight);
    });

    var link = document.createElement('a');
    var slug = (bill.title || 'canteen-receipt').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    link.download = (slug || 'canteen-receipt') + '.png';
    link.href = canvas.toDataURL('image/png');
    link.click();
    showToast('Thermal receipt PNG saved!');
  }

  // Event Listeners
  el.billTitle.addEventListener('input', function () {
    state.title = el.billTitle.value;
    renderAll();
  });

  el.currencySelect.addEventListener('change', function () {
    state.currency = el.currencySelect.value;
    renderAll();
  });

  el.paidBySelect.addEventListener('change', function () {
    state.paidById = el.paidBySelect.value;
    renderAll();
  });

  el.btnLoadSample.addEventListener('click', function () {
    state = createSampleState();
    newItemAssigneeIds = state.participants.map(function (p) { return p.id; });
    editingItemId = null;
    renderAll();
    showToast('Loaded sample canteen hangout bill');
  });

  el.btnResetBill.addEventListener('click', function () {
    state = createEmptyState();
    newItemAssigneeIds = [];
    editingItemId = null;
    renderAll();
    el.participantInput.focus();
    showToast('Started a fresh bill');
  });

  el.participantForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var raw = el.participantInput.value.trim();
    if (!raw) return;

    var names = raw.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
    var added = 0;
    var skipped = 0;

    names.forEach(function (name) {
      var exists = state.participants.some(function (p) {
        return p.name.toLowerCase() === name.toLowerCase();
      });
      if (exists) {
        skipped += 1;
        return;
      }
      var color = PALETTE[state.participants.length % PALETTE.length];
      var person = { id: uid('p'), name: name, color: color };
      state.participants.push(person);
      newItemAssigneeIds.push(person.id);
      added += 1;
    });

    el.participantInput.value = '';
    if (skipped > 0 && added === 0) {
      showToast('Participant already exists');
    } else if (skipped > 0) {
      showToast('Added ' + added + ' friend(s); skipped duplicate');
    }
    renderAll();
  });

  el.participantsList.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-remove-participant]');
    if (!btn) return;
    var pid = btn.getAttribute('data-remove-participant');
    state.participants = state.participants.filter(function (p) { return p.id !== pid; });
    if (state.paidById === pid) state.paidById = '';
    state.items.forEach(function (item) {
      item.assigneeIds = (item.assigneeIds || []).filter(function (id) { return id !== pid; });
    });
    newItemAssigneeIds = newItemAssigneeIds.filter(function (id) { return id !== pid; });
    renderAll();
  });

  el.newItemAssignees.addEventListener('click', function (e) {
    var chip = e.target.closest('[data-new-assignee]');
    if (!chip) return;
    var pid = chip.getAttribute('data-new-assignee');
    var idx = newItemAssigneeIds.indexOf(pid);
    if (idx === -1) {
      newItemAssigneeIds.push(pid);
    } else {
      newItemAssigneeIds.splice(idx, 1);
    }
    renderNewItemAssignees();
  });

  el.btnAssignAll.addEventListener('click', function () {
    newItemAssigneeIds = state.participants.map(function (p) { return p.id; });
    renderNewItemAssignees();
  });

  el.btnAssignNone.addEventListener('click', function () {
    newItemAssigneeIds = [];
    renderNewItemAssignees();
  });

  document.querySelectorAll('.snack-preset').forEach(function (btn) {
    btn.addEventListener('click', function () {
      el.itemName.value = btn.getAttribute('data-name') || '';
      el.itemPrice.value = btn.getAttribute('data-price') || '';
      if (!el.itemQty.value || Number(el.itemQty.value) < 1) {
        el.itemQty.value = 1;
      }
      el.itemPrice.focus();
    });
  });

  el.itemForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var name = el.itemName.value.trim();
    var qty = Math.max(1, Math.round(Number(el.itemQty.value) || 1));
    var unitPrice = Number(el.itemPrice.value);

    if (!name || !Number.isFinite(unitPrice) || unitPrice < 0) {
      showToast('Enter a valid item name and price');
      return;
    }

    state.items.push({
      id: uid('i'),
      name: name,
      qty: qty,
      unitPrice: unitPrice,
      assigneeIds: newItemAssigneeIds.slice()
    });

    el.itemName.value = '';
    el.itemQty.value = 1;
    el.itemPrice.value = '';
    el.itemName.focus();
    renderAll();
  });

  el.itemsList.addEventListener('click', function (e) {
    var toggleChip = e.target.closest('[data-toggle-item]');
    if (toggleChip) {
      var itemId = toggleChip.getAttribute('data-toggle-item');
      var pid = toggleChip.getAttribute('data-toggle-person');
      var item = state.items.find(function (it) { return it.id === itemId; });
      if (!item) return;
      item.assigneeIds = item.assigneeIds || [];
      var idx = item.assigneeIds.indexOf(pid);
      if (idx === -1) item.assigneeIds.push(pid);
      else item.assigneeIds.splice(idx, 1);
      renderAll();
      return;
    }

    var allBtn = e.target.closest('[data-item-all]');
    if (allBtn) {
      var allItemId = allBtn.getAttribute('data-item-all');
      var targetItem = state.items.find(function (it) { return it.id === allItemId; });
      if (!targetItem) return;
      var allIds = state.participants.map(function (p) { return p.id; });
      var currentlyAll = allIds.every(function (id) {
        return (targetItem.assigneeIds || []).indexOf(id) !== -1;
      });
      targetItem.assigneeIds = currentlyAll ? [] : allIds;
      renderAll();
      return;
    }

    var editBtn = e.target.closest('[data-edit-item]');
    if (editBtn) {
      editingItemId = editBtn.getAttribute('data-edit-item');
      renderAll();
      return;
    }

    var cancelBtn = e.target.closest('[data-cancel-edit]');
    if (cancelBtn) {
      editingItemId = null;
      renderAll();
      return;
    }

    var removeBtn = e.target.closest('[data-remove-item]');
    if (removeBtn) {
      var removeId = removeBtn.getAttribute('data-remove-item');
      state.items = state.items.filter(function (it) { return it.id !== removeId; });
      if (editingItemId === removeId) editingItemId = null;
      renderAll();
    }
  });

  el.itemsList.addEventListener('submit', function (e) {
    var form = e.target.closest('[data-save-item]');
    if (!form) return;
    e.preventDefault();
    var itemId = form.getAttribute('data-save-item');
    var item = state.items.find(function (it) { return it.id === itemId; });
    if (!item) return;

    var name = form.elements.name.value.trim();
    var qty = Math.max(1, Math.round(Number(form.elements.qty.value) || 1));
    var unitPrice = Number(form.elements.unitPrice.value);
    if (!name || !Number.isFinite(unitPrice) || unitPrice < 0) {
      showToast('Enter a valid item name and price');
      return;
    }
    item.name = name;
    item.qty = qty;
    item.unitPrice = unitPrice;
    editingItemId = null;
    renderAll();
  });

  // Tax listeners
  function updateTax() {
    state.tax = {
      label: el.taxLabel.value,
      mode: el.taxMode.value,
      value: Math.max(0, Number(el.taxValue.value) || 0)
    };
    renderAll();
  }
  el.taxLabel.addEventListener('input', updateTax);
  el.taxMode.addEventListener('change', updateTax);
  el.taxValue.addEventListener('input', updateTax);

  // Extra charges listeners
  el.extraForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var name = el.extraName.value.trim() || 'Extra Charge';
    var mode = el.extraMode.value === 'percent' ? 'percent' : 'flat';
    var value = Number(el.extraValue.value);

    if (!Number.isFinite(value) || value < 0) {
      showToast('Enter a valid charge amount');
      return;
    }

    state.extras.push({
      id: uid('e'),
      name: name,
      mode: mode,
      value: value
    });
    el.extraName.value = '';
    el.extraValue.value = '';
    el.extraName.focus();
    renderAll();
  });

  el.extrasList.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-remove-extra]');
    if (!btn) return;
    var eid = btn.getAttribute('data-remove-extra');
    state.extras = state.extras.filter(function (ex) { return ex.id !== eid; });
    renderAll();
  });

  // Export & Copy listeners
  el.btnCopyReceipt.addEventListener('click', function () {
    var bill = BillSplitter.calculateBill(state);
    var text = BillSplitter.formatThermalReceiptText(bill, formatDateBadge(state.createdAt));
    copyTextToClipboard(text, 'Thermal receipt copied to clipboard!');
  });

  el.btnCopyCompact.addEventListener('click', function () {
    var bill = BillSplitter.calculateBill(state);
    var text = BillSplitter.formatCompactSummaryText(bill);
    copyTextToClipboard(text, 'Quick split summary copied!');
  });

  el.btnDownloadPng.addEventListener('click', downloadReceiptPng);
  el.btnPrint.addEventListener('click', function () {
    window.print();
  });

  // Boot
  state = loadState();
  newItemAssigneeIds = state.participants.map(function (p) { return p.id; });
  renderAll();
})();
