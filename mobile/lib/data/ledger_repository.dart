import 'package:intl/intl.dart';

import '../core/api_client.dart';
import '../core/money.dart';
import 'billing_models.dart';
import 'collection_models.dart';
import 'expense_models.dart';
import 'models.dart';

/// Every API call the app makes. Widgets never talk HTTP directly.
class LedgerRepository {
  LedgerRepository(this._api, this.currency);

  final ApiClient _api;
  final String currency;

  Future<Dashboard> dashboard() async => Dashboard.fromJson(
    (await _api.get('/api/vendor/dashboard?view=home&week=1') as Map)
        .cast<String, dynamic>(),
    currency,
  );

  Future<CollectionsOverview> collections() async =>
      CollectionsOverview.fromJson(await _api.get('/api/collections') as Map);

  Future<void> saveCollectionFollowUp(
    CollectionCustomer customer, {
    DateTime? nextDate,
    required String note,
  }) => _api.patch('/api/collections', {
    'customerId': customer.id,
    'nextDate': nextDate == null ? null : _ymd(nextDate),
    'note': note,
    'revision': customer.followUp?.revision,
  });

  Future<List<Customer>> customers() async {
    final list = (await _api.get('/api/customers') as List?) ?? const [];
    return list
        .whereType<Map>()
        .map((m) => Customer.fromJson(m.cast<String, dynamic>(), currency))
        .toList();
  }

  /// Statements request the server's maximum and check for incomplete history.
  Future<CustomerDetail> customer(String id, {int limit = 50}) async {
    final j =
        (await _api.get(
                  '/api/customers/${Uri.encodeComponent(id)}?limit=$limit',
                )
                as Map)
            .cast<String, dynamic>();
    final raw = (j['transactions'] as List?) ?? const [];
    final entries =
        raw
            .whereType<Map>()
            .map((m) => Entry.fromJson(m.cast<String, dynamic>(), currency))
            .whereType<Entry>()
            .toList()
          ..sort((a, b) => b.date.compareTo(a.date));
    return CustomerDetail(
      customer: Customer.fromJson(j, currency),
      entries: entries,
      historyMayBeIncomplete:
          raw.length >= limit || raw.length != entries.length,
    );
  }

  Future<Customer> addCustomer({
    required String name,
    String? phone,
    Money? creditLimit,
  }) async {
    final j = await _api.post('/api/customers', {
      'name': name,
      if (phone != null && phone.isNotEmpty) 'phoneNumber': phone,
      if (creditLimit != null) 'creditLimit': creditLimit.toDecimalString(),
    });
    return Customer.fromJson((j as Map).cast<String, dynamic>(), currency);
  }

  Future<void> updateCustomer(
    String id, {
    required String name,
    String? phone,
    Money? creditLimit,
    DateTime? dueDate,
  }) async {
    await _api.patch('/api/customers/${Uri.encodeComponent(id)}', {
      'name': name,
      'phoneNumber': phone ?? '',
      'creditLimit': creditLimit?.toDecimalString(),
      'dueDate': dueDate == null ? null : _ymd(dueDate),
    });
  }

  /// Undo = post the opposite entry. The original stays, marked reversed.
  Future<void> reverseEntry(Entry e, {String? reason}) async {
    if (e.kind == PartyKind.customer) {
      await _api.post(
        '/api/transactions/${Uri.encodeComponent(e.id)}/reverse',
        {'customerId': e.customerId, 'reason': ?reason},
      );
    } else {
      await _api.post(
        '/api/suppliers/${Uri.encodeComponent(e.customerId)}/entries/${Uri.encodeComponent(e.id)}/reverse',
        {'reason': ?reason},
      );
    }
  }

  // ---------------------------------------------------------------- suppliers
  Future<List<Supplier>> suppliers() async {
    final list = (await _api.get('/api/suppliers') as List?) ?? const [];
    return list
        .whereType<Map>()
        .map((m) => Supplier.fromJson(m.cast<String, dynamic>(), currency))
        .toList();
  }

  Future<SupplierDetail> supplier(String id, {int limit = 50}) async {
    final j =
        (await _api.get(
                  '/api/suppliers/${Uri.encodeComponent(id)}?limit=$limit',
                )
                as Map)
            .cast<String, dynamic>();
    final s = Supplier.fromJson(j, currency);
    final raw = (j['entries'] as List?) ?? const [];
    final entries =
        raw
            .whereType<Map>()
            .map(
              (m) => Entry.fromSupplierJson(
                m.cast<String, dynamic>(),
                currency,
                supplierName: s.name,
              ),
            )
            .whereType<Entry>()
            .toList()
          ..sort((a, b) => b.date.compareTo(a.date));
    return SupplierDetail(
      supplier: s,
      entries: entries,
      historyMayBeIncomplete:
          j['hasMore'] == true ||
          raw.length >= limit ||
          raw.length != entries.length,
    );
  }

  Future<Supplier> addSupplier({required String name, String? phone}) async {
    final j = await _api.post('/api/suppliers', {
      'name': name,
      if (phone != null && phone.isNotEmpty) 'phoneNumber': phone,
    });
    return Supplier.fromJson((j as Map).cast<String, dynamic>(), currency);
  }

  Future<void> updateSupplier(
    String id, {
    required String name,
    String? phone,
    DateTime? dueDate,
  }) => _api.patch('/api/suppliers/${Uri.encodeComponent(id)}', {
    'name': name,
    'phoneNumber': phone ?? '',
    'dueDate': dueDate == null ? null : _ymd(dueDate),
  });

  Future<void> deleteSupplier(String id) =>
      _api.delete('/api/suppliers/${Uri.encodeComponent(id)}');

  Future<void> addSupplierEntry({
    required String supplierId,
    required EntryType type,
    required Money amount,
    String? note,
    DateTime? date,
    required String idempotencyKey,
  }) => _api.post(
    '/api/suppliers/${Uri.encodeComponent(supplierId)}/entries',
    {
      'type': type == EntryType.credit ? 'PURCHASE' : 'PAYMENT',
      'amount': amount.toDecimalString(),
      if (note != null && note.trim().isNotEmpty) 'description': note.trim(),
      if (date != null) 'date': date.toUtc().toIso8601String(),
    },
    idempotencyKey: idempotencyKey,
  );

  Future<Profile> updateUpiId(Profile p, String? upi) async {
    await _api.patch('/api/vendor/profile', {'upiId': upi});
    return p.copyWith(upiId: upi, clearUpi: upi == null);
  }

  // ---------------------------------------------------------------- inventory
  Future<List<Item>> items() async {
    final list = (await _api.get('/api/items') as List?) ?? const [];
    return list
        .whereType<Map>()
        .map((m) => Item.fromJson(m.cast<String, dynamic>(), currency))
        .toList();
  }

  Future<ItemDetail> item(String id) async {
    final j = (await _api.get('/api/items/${Uri.encodeComponent(id)}') as Map)
        .cast<String, dynamic>();
    final moves = ((j['movements'] as List?) ?? const [])
        .whereType<Map>()
        .map((m) => StockMovement.fromJson(m.cast<String, dynamic>()))
        .toList();
    return ItemDetail(Item.fromJson(j, currency), moves);
  }

  /// Fields as typed (exact decimals); the server validates and answers with a `field` on 400.
  Future<Item> addItem(
    Map<String, dynamic> body, {
    required String idempotencyKey,
  }) async => Item.fromJson(
    (await _api.post('/api/items', body, idempotencyKey: idempotencyKey) as Map)
        .cast<String, dynamic>(),
    currency,
  );

  Future<Item> updateItem(String id, Map<String, dynamic> body) async =>
      Item.fromJson(
        (await _api.patch('/api/items/${Uri.encodeComponent(id)}', body) as Map)
            .cast<String, dynamic>(),
        currency,
      );

  /// type: PURCHASE | ADJUST_IN | ADJUST_OUT.
  Future<void> moveStock(
    String id, {
    required String type,
    required String quantity,
    String? note,
    required String idempotencyKey,
  }) => _api.post('/api/items/${Uri.encodeComponent(id)}/stock', {
    'type': type,
    'quantity': quantity,
    if (note != null && note.trim().isNotEmpty) 'note': note.trim(),
  }, idempotencyKey: idempotencyKey);

  // ----------------------------------------------------------------- invoices
  Future<List<Invoice>> invoices() async {
    final list = (await _api.get('/api/invoices') as List?) ?? const [];
    return list
        .whereType<Map>()
        .map((m) => Invoice.fromJson(m.cast<String, dynamic>()))
        .toList();
  }

  Future<Invoice> invoice(String id) async => Invoice.fromJson(
    (await _api.get('/api/invoices/${Uri.encodeComponent(id)}') as Map)
        .cast<String, dynamic>(),
  );

  Future<Invoice> createInvoice(
    Map<String, dynamic> body, {
    required String idempotencyKey,
  }) async => Invoice.fromJson(
    (await _api.post('/api/invoices', body, idempotencyKey: idempotencyKey)
            as Map)
        .cast<String, dynamic>(),
  );

  Future<Invoice> cancelInvoice(String id, String reason) async =>
      Invoice.fromJson(
        (await _api.post('/api/invoices/${Uri.encodeComponent(id)}/cancel', {
                  'reason': reason,
                })
                as Map)
            .cast<String, dynamic>(),
      );

  Future<GstProfile> gstProfile() async => GstProfile.fromJson(
    (await _api.get('/api/vendor/profile') as Map).cast<String, dynamic>(),
  );

  Future<GstProfile> updateGstProfile(Map<String, dynamic> body) async =>
      GstProfile.fromJson(
        (await _api.patch('/api/vendor/profile', body) as Map)
            .cast<String, dynamic>(),
      );

  // -------------------------------------------------------------- attachments
  Future<Attachment> uploadAttachment(
    Entry e, {
    required List<int> bytes,
    required String filename,
    required String contentType,
  }) async {
    final j = await _api.postFile(
      '/api/attachments',
      fields: {
        'kind': e.kind == PartyKind.customer ? 'customer' : 'supplier',
        'partyId': e.customerId,
        'entryId': e.id,
      },
      bytes: bytes,
      filename: filename,
      contentType: contentType,
    );
    return Attachment.listFrom([j]).first;
  }

  Future<List<int>> attachmentBytes(String id) =>
      _api.getBytes('/api/attachments/${Uri.encodeComponent(id)}');
  Future<void> removeAttachment(String id) =>
      _api.delete('/api/attachments/${Uri.encodeComponent(id)}');

  Future<String?> changePassword(String current, String next) async {
    final result = await _api.post('/api/auth/change-password', {
      'currentPassword': current,
      'newPassword': next,
    });
    return result is Map ? result['access_token'] as String? : null;
  }

  static String _ymd(DateTime d) => DateFormat('yyyy-MM-dd').format(d);

  Future<void> deleteCustomer(String id) =>
      _api.delete('/api/customers/${Uri.encodeComponent(id)}');

  Future<List<Entry>> recentEntries({bool home = false}) async {
    final list =
        (await _api.get(
              home ? '/api/transactions?limit=6' : '/api/transactions',
            )
            as List?) ??
        const [];
    return list
        .whereType<Map>()
        .map((m) => Entry.fromJson(m.cast<String, dynamic>(), currency))
        .whereType<Entry>()
        .toList();
  }

  /// Posts a credit or payment. [idempotencyKey] must be the same for every
  /// retry of one user action, so a retry after a timeout cannot post twice.
  Future<void> addEntry({
    required String customerId,
    required EntryType type,
    required Money amount,
    String? note,
    DateTime? date,
    required String idempotencyKey,
  }) async {
    await _api.post('/api/transactions', {
      'customerId': customerId,
      'type': type == EntryType.credit ? 'CREDIT' : 'PAYMENT',
      'amount': amount.toDecimalString(),
      if (note != null && note.trim().isNotEmpty) 'description': note.trim(),
      if (date != null) 'date': date.toUtc().toIso8601String(),
    }, idempotencyKey: idempotencyKey);
  }

  /// Totals for the same number of days just before [from].
  Future<ReportComparison> compareReport(DateTime from, DateTime to) async {
    final f = DateFormat('yyyy-MM-dd');
    final response =
        await _api.post('/api/transactions/report', {
              'startDate': f.format(from),
              'endDate': f.format(to),
              'comparePrevious': true,
            })
            as Map;
    final prior = response['comparison'] as Map;
    return ReportComparison(
      from: DateTime.tryParse('${prior['startDate']}'),
      to: DateTime.tryParse('${prior['endDate']}'),
      credit: Money.fromApi(prior['totalCredit'], currency),
      payment: Money.fromApi(prior['totalPayment'], currency),
    );
  }

  Future<ExpenseList> expenses(DateTime from, DateTime to) async =>
      ExpenseList.fromJson(
        await _api.get('/api/expenses?from=${_ymd(from)}&to=${_ymd(to)}')
            as Map,
      );

  Future<void> addExpense({
    required String category,
    required Money amount,
    required DateTime date,
    required String paymentMode,
    String? note,
    required String idempotencyKey,
  }) => _api.post('/api/expenses', {
    'category': category,
    'amount': amount.toDecimalString(),
    'date': _ymd(date),
    'paymentMode': paymentMode,
    'note': note,
  }, idempotencyKey: idempotencyKey);

  Future<void> deleteExpense(String id) =>
      _api.delete('/api/expenses/${Uri.encodeComponent(id)}');

  Future<Report> report(DateTime from, DateTime to) async {
    final f = DateFormat('yyyy-MM-dd');
    final j =
        (await _api.post('/api/transactions/report', {
                  'startDate': f.format(from),
                  'endDate': f.format(to),
                })
                as Map)
            .cast<String, dynamic>();
    final rows = j['transactions'];
    if (rows is! List || (j['currency'] != null && j['currency'] != currency)) {
      throw ApiException('Check the shop currency and reload this report.');
    }
    final entries = rows
        .whereType<Map>()
        .map((m) => Entry.fromJson(m.cast<String, dynamic>(), currency))
        .whereType<Entry>()
        .toList();
    if (rows.length != entries.length) {
      throw ApiException(
        'Some entries could not be read. Check the ledger before using these totals.',
      );
    }
    final report = Report.fromEntries(entries, currency);
    final summary = j['summary'];
    if (summary is Map &&
        summary.containsKey('totalCreditMinor') &&
        (summary['totalCreditMinor'] != report.credit.minor.toString() ||
            summary['totalPaymentMinor'] != report.payment.minor.toString() ||
            summary['count'] != report.count)) {
      throw ApiException(
        'The report totals do not match the entries. Reload the ledger.',
      );
    }
    return report;
  }

  Future<Profile> updateBusinessName(Profile p, String name) async {
    await _api.patch('/api/vendor/profile', {'businessName': name});
    return p.copyWith(businessName: name);
  }
}
