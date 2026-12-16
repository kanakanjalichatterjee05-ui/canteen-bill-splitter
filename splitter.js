(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.BillSplitter = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /**
   * Convert a decimal currency value to integer minor units (cents/paise).
   */
  function toCents(amount) {
    var num = Number(amount);
    if (!Number.isFinite(num) || num < 0) return 0;
    return Math.round(num * 100);
  }

  /**
   * Format integer minor units (cents/paise) to fixed 2-decimal string.
   */
  function formatAmount(cents) {
    var safe = Number.isFinite(cents) ? Math.round(cents) : 0;
    return (safe / 100).toFixed(2);
  }

  /**
   * Format with currency prefix.
   */
  function formatMoney(cents, currency) {
    var curr = currency || '₹';
    return curr + formatAmount(cents);
  }

  /**
   * Distribute an integer amount of cents across `count` recipients as evenly as possible.
   * Uses `rotationOffset` so repeated 1-cent remainders don't always land on index 0.
   */
  function splitCentsEvenly(totalCents, count, rotationOffset) {
    if (count <= 0) return [];
    var safeTotal = Math.round(totalCents);
    var base = Math.floor(safeTotal / count);
    var remainder = safeTotal - base * count;
    var offset = ((rotationOffset || 0) % count + count) % count;
    var shares = new Array(count);

    for (var i = 0; i < count; i++) {
      shares[i] = base;
    }
    for (var r = 0; r < remainder; r++) {
      shares[(offset + r) % count] += 1;
    }
    return shares;
  }

  /**
   * Compute full bill breakdown from session state.
   * State shape:
   * {
   *   title: string,
   *   currency: string,
   *   paidById: string,
   *   participants: [{ id, name, color }],
   *   items: [{ id, name, qty, unitPrice, assigneeIds: string[] }],
   *   tax: { label, mode: 'percent'|'flat', value: number },
   *   extras: [{ id, name, mode: 'percent'|'flat', value: number }]
   * }
   */
  function calculateBill(state) {
    var participants = Array.isArray(state.participants) ? state.participants : [];
    var items = Array.isArray(state.items) ? state.items : [];
    var extras = Array.isArray(state.extras) ? state.extras : [];
    var tax = state.tax || { label: 'GST / Tax', mode: 'percent', value: 0 };

    var participantMap = {};
    var personResults = participants.map(function (p, idx) {
      var entry = {
        id: p.id,
        name: p.name,
        color: p.color,
        index: idx,
        items: [],
        itemsSubtotalCents: 0,
        taxShareCents: 0,
        extrasShareCents: 0,
        taxAndExtrasShareCents: 0,
        totalCents: 0
      };
      participantMap[p.id] = entry;
      return entry;
    });

    var itemsSubtotalCents = 0;
    var assignedItemsSubtotalCents = 0;
    var unassignedItems = [];
    var computedItems = [];

    items.forEach(function (item, itemIdx) {
      var qty = Math.max(1, Math.round(Number(item.qty) || 1));
      var unitCents = toCents(item.unitPrice);
      var lineTotalCents = qty * unitCents;
      itemsSubtotalCents += lineTotalCents;

      // Keep only valid active participant IDs (deduplicated)
      var seen = {};
      var validAssignees = [];
      (item.assigneeIds || []).forEach(function (pid) {
        if (participantMap[pid] && !seen[pid]) {
          seen[pid] = true;
          validAssignees.push(pid);
        }
      });

      var isAssigned = validAssignees.length > 0;
      if (isAssigned) {
        assignedItemsSubtotalCents += lineTotalCents;
        var shares = splitCentsEvenly(lineTotalCents, validAssignees.length, itemIdx);
        validAssignees.forEach(function (pid, sIdx) {
          var person = participantMap[pid];
          var shareCents = shares[sIdx];
          person.itemsSubtotalCents += shareCents;
          person.items.push({
            id: item.id,
            name: item.name,
            qty: qty,
            lineTotalCents: lineTotalCents,
            sharedWithCount: validAssignees.length,
            shareCents: shareCents
          });
        });
      } else {
        unassignedItems.push({
          id: item.id,
          name: item.name,
          qty: qty,
          lineTotalCents: lineTotalCents
        });
      }

      computedItems.push({
        id: item.id,
        name: item.name,
        qty: qty,
        unitCents: unitCents,
        lineTotalCents: lineTotalCents,
        assigneeIds: validAssignees,
        assigneeNames: validAssignees.map(function (pid) { return participantMap[pid].name; }),
        perAssigneeCents: isAssigned ? Math.round(lineTotalCents / validAssignees.length) : 0,
        isAssigned: isAssigned
      });
    });

    var unassignedSubtotalCents = itemsSubtotalCents - assignedItemsSubtotalCents;

    // Tax calculation
    var taxValueNum = Math.max(0, Number(tax.value) || 0);
    var taxCents = tax.mode === 'percent'
      ? Math.round(itemsSubtotalCents * (taxValueNum / 100))
      : toCents(taxValueNum);

    // Extra charges calculation
    var computedExtras = extras.map(function (extra) {
      var valNum = Math.max(0, Number(extra.value) || 0);
      var cents = extra.mode === 'percent'
        ? Math.round(itemsSubtotalCents * (valNum / 100))
        : toCents(valNum);
      return {
        id: extra.id,
        name: extra.name || 'Extra Charge',
        mode: extra.mode === 'percent' ? 'percent' : 'flat',
        value: valNum,
        amountCents: cents
      };
    });

    var extrasTotalCents = computedExtras.reduce(function (sum, ex) {
      return sum + ex.amountCents;
    }, 0);

    var taxAndExtrasTotalCents = taxCents + extrasTotalCents;
    var grandTotalCents = itemsSubtotalCents + taxAndExtrasTotalCents;
    var assignedGrandTotalCents = assignedItemsSubtotalCents + (personResults.length > 0 ? taxAndExtrasTotalCents : 0);

    // Split taxes and extra charges evenly across all active participants
    if (personResults.length > 0) {
      var taxShares = splitCentsEvenly(taxCents, personResults.length, 0);
      var extrasShares = splitCentsEvenly(extrasTotalCents, personResults.length, taxCents > 0 ? 1 : 0);

      personResults.forEach(function (person, idx) {
        person.taxShareCents = taxShares[idx];
        person.extrasShareCents = extrasShares[idx];
        person.taxAndExtrasShareCents = person.taxShareCents + person.extrasShareCents;
        person.totalCents = person.itemsSubtotalCents + person.taxAndExtrasShareCents;
      });
    }

    var paidByPerson = state.paidById && participantMap[state.paidById]
      ? participantMap[state.paidById]
      : null;

    return {
      title: (state.title || '').trim() || 'CANTEEN HANGOUT',
      currency: state.currency || '₹',
      paidBy: paidByPerson ? { id: paidByPerson.id, name: paidByPerson.name } : null,
      participants: personResults,
      items: computedItems,
      unassignedItems: unassignedItems,
      unassignedSubtotalCents: unassignedSubtotalCents,
      itemsSubtotalCents: itemsSubtotalCents,
      assignedItemsSubtotalCents: assignedItemsSubtotalCents,
      tax: {
        label: (tax.label || '').trim() || 'GST / Tax',
        mode: tax.mode === 'percent' ? 'percent' : 'flat',
        value: taxValueNum,
        amountCents: taxCents
      },
      extras: computedExtras,
      extrasTotalCents: extrasTotalCents,
      taxAndExtrasTotalCents: taxAndExtrasTotalCents,
      grandTotalCents: grandTotalCents,
      assignedGrandTotalCents: assignedGrandTotalCents
    };
  }

  /**
   * Pad/align left and right strings to fixed thermal column width.
   */
  function lineLR(left, right, width) {
    var w = width || 40;
    var l = String(left || '');
    var r = String(right || '');
    var minGap = 1;
    var maxLeft = Math.max(4, w - r.length - minGap);
    if (l.length > maxLeft) {
      l = l.slice(0, maxLeft - 1) + '…';
    }
    var spaces = Math.max(minGap, w - l.length - r.length);
    return l + ' '.repeat(spaces) + r;
  }

  function centerText(text, width) {
    var w = width || 40;
    var t = String(text || '').slice(0, w);
    var leftPad = Math.max(0, Math.floor((w - t.length) / 2));
    return ' '.repeat(leftPad) + t;
  }

  function truncate(str, max) {
    var s = String(str || '');
    return s.length > max ? s.slice(0, max - 1) + '…' : s;
  }

  /**
   * Generate a crisp 40-column thermal-receipt style plain text summary.
   */
  function formatThermalReceiptText(bill, dateStr) {
    var W = 40;
    var hr = '-'.repeat(W);
    var dhr = '='.repeat(W);
    var c = bill.currency;
    var lines = [];

    lines.push(dhr);
    lines.push(centerText(bill.title.toUpperCase(), W));
    lines.push(centerText('CANTEEN BILL SPLIT RECEIPT', W));
    if (dateStr) {
      lines.push(centerText(dateStr, W));
    }
    if (bill.paidBy) {
      lines.push(centerText('PAID BY: ' + bill.paidBy.name.toUpperCase(), W));
    }
    lines.push(dhr);

    // Items section
    lines.push('ITEMS');
    lines.push(hr);
    if (bill.items.length === 0) {
      lines.push('  (No items added yet)');
    } else {
      bill.items.forEach(function (item) {
        var left = (item.qty > 1 ? item.qty + 'x ' : '') + item.name;
        var right = formatMoney(item.lineTotalCents, c);
        lines.push(lineLR(left, right, W));
        if (item.isAssigned) {
          var who = item.assigneeNames.length === bill.participants.length && bill.participants.length > 1
            ? 'All (' + item.assigneeNames.length + ')'
            : item.assigneeNames.join(', ');
          lines.push('  -> ' + truncate(who, W - 5));
        } else {
          lines.push('  -> [UNASSIGNED]');
        }
      });
    }

    lines.push(hr);
    lines.push(lineLR('Items Subtotal', formatMoney(bill.itemsSubtotalCents, c), W));

    if (bill.tax.amountCents > 0 || bill.tax.value > 0) {
      var taxTitle = bill.tax.mode === 'percent'
        ? bill.tax.label + ' (' + bill.tax.value + '%)'
        : bill.tax.label;
      lines.push(lineLR(taxTitle, formatMoney(bill.tax.amountCents, c), W));
    }

    bill.extras.forEach(function (ex) {
      var exTitle = ex.mode === 'percent'
        ? ex.name + ' (' + ex.value + '%)'
        : ex.name;
      lines.push(lineLR(exTitle, formatMoney(ex.amountCents, c), W));
    });

    lines.push(dhr);
    lines.push(lineLR('GRAND TOTAL', formatMoney(bill.grandTotalCents, c), W));
    lines.push(dhr);

    // Per-person breakdown
    lines.push('SPLIT PER PERSON (' + bill.participants.length + ')');
    lines.push(hr);

    if (bill.participants.length === 0) {
      lines.push('  (No friends added yet)');
    } else {
      bill.participants.forEach(function (person, idx) {
        var tag = bill.paidBy && bill.paidBy.id === person.id ? ' [PAID]' : '';
        lines.push(lineLR(person.name + tag, formatMoney(person.totalCents, c), W));
        lines.push(lineLR('  Items', formatMoney(person.itemsSubtotalCents, c), W));
        lines.push(lineLR('  Tax & Extras (Even)', formatMoney(person.taxAndExtrasShareCents, c), W));
        if (idx < bill.participants.length - 1) {
          lines.push('');
        }
      });
    }

    if (bill.unassignedSubtotalCents > 0) {
      lines.push(hr);
      lines.push(lineLR('UNASSIGNED ITEMS', formatMoney(bill.unassignedSubtotalCents, c), W));
    }

    lines.push(dhr);
    lines.push(centerText('THANK YOU! SPLIT FAIRLY.', W));
    lines.push(dhr);

    return lines.join('\n');
  }

  /**
   * Generate a concise chat-friendly summary (who owes whom).
   */
  function formatCompactSummaryText(bill) {
    var c = bill.currency;
    var lines = [];
    lines.push('🧾 ' + bill.title + ' — Total: ' + formatMoney(bill.grandTotalCents, c));
    if (bill.paidBy) {
      lines.push('💳 Paid by: ' + bill.paidBy.name);
    }
    lines.push('');
    bill.participants.forEach(function (p) {
      if (bill.paidBy && bill.paidBy.id === p.id) {
        lines.push('• ' + p.name + ': ' + formatMoney(p.totalCents, c) + ' (Paid bill)');
      } else if (bill.paidBy) {
        lines.push('• ' + p.name + ' owes ' + bill.paidBy.name + ': ' + formatMoney(p.totalCents, c));
      } else {
        lines.push('• ' + p.name + ': ' + formatMoney(p.totalCents, c));
      }
    });
    if (bill.unassignedSubtotalCents > 0) {
      lines.push('');
      lines.push('⚠️ Unassigned items: ' + formatMoney(bill.unassignedSubtotalCents, c));
    }
    return lines.join('\n');
  }

  return {
    toCents: toCents,
    formatAmount: formatAmount,
    formatMoney: formatMoney,
    splitCentsEvenly: splitCentsEvenly,
    calculateBill: calculateBill,
    formatThermalReceiptText: formatThermalReceiptText,
    formatCompactSummaryText: formatCompactSummaryText
  };
}));
