import '../core/money.dart';

DateTime? _date(Object? v) =>
    v is String ? DateTime.tryParse(v)?.toLocal() : null;
String? _str(Object? v) => v is String && v.trim().isNotEmpty ? v.trim() : null;

class Profile {
  const Profile({
    required this.id,
    required this.businessName,
    required this.phoneNumber,
    required this.currency,
    required this.planType,
    required this.planStatus,
    this.daysLeft,
    this.planEndDate,
    this.storeSource,
    this.timezone,
    this.upiId,
    this.onboardingPending = false,
    this.signInWith = const {'password'},
  });

  final String id;
  final String businessName;
  final String? phoneNumber;
  final String currency;
  final String planType;
  final String planStatus;
  final int? daysLeft;
  final DateTime? planEndDate;
  final String? storeSource;
  final String? timezone;
  final String? upiId;
  final bool onboardingPending;

  /// Ways into this account: `password`, `google`, `apple`.
  final Set<String> signInWith;

  factory Profile.fromJson(Map<String, dynamic> j) {
    final sub =
        (j['subscription'] as Map?)?.cast<String, dynamic>() ?? const {};
    return Profile(
      id: j['id'] as String,
      businessName: _str(j['businessName']) ?? 'My Business',
      phoneNumber: _str(j['phoneNumber']),
      currency: (_str(j['currency']) ?? 'INR').toUpperCase(),
      timezone: _str(j['timezone']),
      upiId: _str(j['upiId']),
      planType: _str(sub['planType']) ?? 'FREE',
      planStatus: _str(sub['status']) ?? 'ACTIVE',
      daysLeft: (sub['daysLeft'] as num?)?.toInt(),
      planEndDate: _date(sub['endDate']),
      storeSource: _str(sub['storeSource']),
      signInWith: signInMethods(j['signInMethods']),
    );
  }

  static Set<String> signInMethods(Object? j) => j is Map
      ? {
          for (final e in j.entries)
            if (e.value == true) '${e.key}',
        }
      : const {'password'};

  Profile copyWith({
    String? businessName,
    String? upiId,
    bool clearUpi = false,
    bool? onboardingPending,
    Set<String>? signInWith,
  }) => Profile(
    id: id,
    businessName: businessName ?? this.businessName,
    upiId: clearUpi ? null : (upiId ?? this.upiId),
    phoneNumber: phoneNumber,
    currency: currency,
    planType: planType,
    planStatus: planStatus,
    daysLeft: daysLeft,
    planEndDate: planEndDate,
    storeSource: storeSource,
    timezone: timezone,
    onboardingPending: onboardingPending ?? this.onboardingPending,
    signInWith: signInWith ?? this.signInWith,
  );
}

enum EntryType { credit, payment }

/// Customer: money owed TO the business. Supplier: money the business OWES.
enum PartyKind { customer, supplier }

/// Due-date status relative to today (local calendar days).
class DueStatus {
  const DueStatus(this.days);

  /// Days until due (negative = overdue by that many days).
  final int days;
  bool get overdue => days < 0;
  String get label => days < 0
      ? 'Overdue ${-days} day${days == -1 ? '' : 's'}'
      : days == 0
      ? 'Due today'
      : 'Due in $days day${days == 1 ? '' : 's'}';

  static DueStatus? of(DateTime? due, {DateTime? now}) {
    if (due == null) return null;
    final n = now ?? DateTime.now();
    final today = DateTime(n.year, n.month, n.day);
    return DueStatus(
      DateTime(due.year, due.month, due.day).difference(today).inDays,
    );
  }
}

DateTime? _ymd(Object? v) {
  if (v is! String || !RegExp(r'^\d{4}-\d{2}-\d{2}$').hasMatch(v)) return null;
  final p = v.split('-').map(int.parse).toList();
  return DateTime(p[0], p[1], p[2]);
}

class Customer {
  const Customer({
    required this.id,
    required this.name,
    this.phoneNumber,
    required this.balance,
    this.creditLimit,
    this.createdAt,
    this.dueDate,
  });

  final String id;
  final String name;
  final String? phoneNumber;

  /// Positive: the customer owes the business. Negative: advance paid.
  final Money balance;
  final Money? creditLimit;
  final DateTime? createdAt;
  final DateTime? dueDate;

  /// Due status only matters while money is owed.
  DueStatus? get due => balance.isPositive ? DueStatus.of(dueDate) : null;

  bool get isOverLimit =>
      creditLimit != null && creditLimit!.isPositive && balance > creditLimit!;
  String get initials {
    final parts = name
        .trim()
        .split(RegExp(r'\s+'))
        .where((p) => p.isNotEmpty)
        .toList();
    if (parts.isEmpty) return '?';
    return (parts.first[0] + (parts.length > 1 ? parts.last[0] : ''))
        .toUpperCase();
  }

  factory Customer.fromJson(Map<String, dynamic> j, String currency) {
    final limit = j['creditLimit'];
    return Customer(
      id: (j['id'] ?? '') as String,
      name: _str(j['name']) ?? _str(j['phoneNumber']) ?? 'Unnamed customer',
      phoneNumber: _str(j['phoneNumber']),
      balance: Money.fromApi(
        j['balance'] ?? j['currentBalance'],
        currency,
        minor: j['balanceMinor'],
      ),
      creditLimit: limit == null || limit == 0
          ? null
          : Money.fromApi(limit, currency),
      createdAt: _date(j['createdAt']),
      dueDate: _ymd(j['dueDate']),
    );
  }
}

class Supplier {
  const Supplier({
    required this.id,
    required this.name,
    this.phoneNumber,
    required this.payable,
    this.dueDate,
  });

  final String id;
  final String name;
  final String? phoneNumber;

  /// Positive: the business owes the supplier. Negative: advance paid.
  final Money payable;
  final DateTime? dueDate;

  DueStatus? get due => payable.isPositive ? DueStatus.of(dueDate) : null;
  String get initials =>
      Customer(id: id, name: name, balance: payable).initials;

  factory Supplier.fromJson(Map<String, dynamic> j, String currency) =>
      Supplier(
        id: (j['id'] ?? '') as String,
        name: _str(j['name']) ?? 'Unnamed supplier',
        phoneNumber: _str(j['phoneNumber']),
        payable: Money.fromApi(
          j['currentPayable'],
          currency,
          minor: j['currentPayableMinor'],
        ),
        dueDate: _ymd(j['dueDate']),
      );
}

/// A bill / receipt photo or PDF attached to an entry (file lives on the server).
class Attachment {
  const Attachment({
    required this.id,
    required this.name,
    required this.contentType,
    required this.size,
  });
  final String id;
  final String name;
  final String contentType;
  final int size;
  bool get isImage => contentType.startsWith('image/');

  static List<Attachment> listFrom(Object? v) => (v is List ? v : const [])
      .whereType<Map>()
      .map(
        (m) => Attachment(
          id: '${m['id'] ?? ''}',
          name: _str(m['name']) ?? 'attachment',
          contentType: _str(m['contentType']) ?? 'application/octet-stream',
          size: (m['size'] as num?)?.toInt() ?? 0,
        ),
      )
      .where((a) => a.id.isNotEmpty)
      .toList();
}

class Entry {
  const Entry({
    required this.id,
    required this.customerId,
    required this.customerName,
    required this.type,
    required this.amount,
    required this.date,
    this.description,
    this.isInvoice = false,
    this.kind = PartyKind.customer,
    this.reversalOf,
    this.reversedBy,
    this.attachments = const [],
  });

  final String id;

  /// Customer id, or supplier id when [kind] is supplier.
  final String customerId;
  final String customerName;
  final EntryType type;
  final Money amount;
  final DateTime date;
  final String? description;
  final bool isInvoice;
  final PartyKind kind;
  final String? reversalOf;
  final String? reversedBy;
  final List<Attachment> attachments;

  bool get isReversal => reversalOf != null;
  bool get isReversed => reversedBy != null;
  bool get countsAsActivity => !isReversal && !isReversed;
  bool get canUndo => customerId.isNotEmpty && countsAsActivity && !isInvoice;

  /// Plain-language label for this entry's direction.
  String get typeLabel => switch ((kind, type)) {
    (PartyKind.customer, EntryType.credit) => 'Credit given',
    (PartyKind.customer, EntryType.payment) => 'Payment received',
    (PartyKind.supplier, EntryType.credit) => 'Purchase on credit',
    (PartyKind.supplier, EntryType.payment) => 'Payment made',
  };

  /// Legacy data used DEBIT for payments; anything else is treated as unknown → payment only if PAYMENT/DEBIT.
  static EntryType? parseType(Object? t) => switch ('$t'.toUpperCase()) {
    'CREDIT' => EntryType.credit,
    'PAYMENT' || 'DEBIT' => EntryType.payment,
    _ => null,
  };

  static Entry? fromJson(Map<String, dynamic> j, String currency) {
    final type = parseType(j['type']);
    if (type == null) return null; // never guess the direction of money
    final cust = (j['customer'] as Map?)?.cast<String, dynamic>();
    return Entry(
      id: (j['id'] ?? '') as String,
      customerId: j['customerRemoved'] == true
          ? ''
          : (j['customerId'] ?? cust?['id'] ?? '') as String,
      customerName: j['customerRemoved'] == true
          ? 'Removed customer'
          : _str(cust?['name']) ?? _str(cust?['phoneNumber']) ?? 'Customer',
      type: type,
      amount: Money.fromApi(j['amount'], currency, minor: j['amountMinor']),
      date: _date(j['date']) ?? _date(j['createdAt']) ?? DateTime.now(),
      description: _str(j['description']),
      isInvoice: j['source'] == 'INVOICE',
      reversalOf: _str(j['reversalOf']),
      reversedBy: _str(j['reversedBy']),
      attachments: Attachment.listFrom(j['attachments']),
    );
  }

  /// Supplier entries: PURCHASE raises what you owe, PAYMENT lowers it.
  static Entry? fromSupplierJson(
    Map<String, dynamic> j,
    String currency, {
    required String supplierName,
  }) {
    final type = switch ('${j['type']}'.toUpperCase()) {
      'PURCHASE' => EntryType.credit,
      'PAYMENT' => EntryType.payment,
      _ => null,
    };
    if (type == null) return null;
    return Entry(
      id: (j['id'] ?? '') as String,
      customerId: (j['supplierId'] ?? '') as String,
      customerName: supplierName,
      type: type,
      kind: PartyKind.supplier,
      amount: Money.fromApi(j['amount'], currency, minor: j['amountMinor']),
      date: _date(j['date']) ?? _date(j['createdAt']) ?? DateTime.now(),
      description: _str(j['description']),
      reversalOf: _str(j['reversalOf']),
      reversedBy: _str(j['reversedBy']),
      attachments: Attachment.listFrom(j['attachments']),
    );
  }
}

class SupplierDetail {
  const SupplierDetail({
    required this.supplier,
    required this.entries,
    this.historyMayBeIncomplete = false,
  });
  final Supplier supplier;
  final List<Entry> entries;
  final bool historyMayBeIncomplete;
}

class CustomerDetail {
  const CustomerDetail({
    required this.customer,
    required this.entries,
    this.historyMayBeIncomplete = false,
  });
  final Customer customer;
  final List<Entry> entries;
  final bool historyMayBeIncomplete;
}

class DashboardCustomerSummary {
  const DashboardCustomerSummary({
    required this.receivable,
    required this.advances,
    required this.overdueCount,
    required this.oldestOverdue,
    this.owingCount,
  });

  final Money receivable;
  final Money advances;
  final int overdueCount;

  /// Customers with a balance to collect. Older servers leave it out.
  final int? owingCount;
  final List<Customer> oldestOverdue;

  factory DashboardCustomerSummary.fromJson(Map<String, dynamic> j, String c) {
    return DashboardCustomerSummary(
      receivable: Money.fromApi(null, c, minor: j['receivableMinor']),
      advances: Money.fromApi(null, c, minor: j['advancesMinor']),
      overdueCount: (j['overdueCount'] as num?)?.toInt() ?? 0,
      owingCount: (j['owingCount'] as num?)?.toInt(),
      oldestOverdue: ((j['oldestOverdue'] as List?) ?? const [])
          .whereType<Map>()
          .map((m) => Customer.fromJson(m.cast<String, dynamic>(), c))
          .toList(),
    );
  }
}

/// The home endpoint returns daily totals, without downloading or caching
/// the customer history of every entry in the last week.
class WeekSummary {
  WeekSummary(this.byDay, this.credit, this.payment);
  final Map<DateTime, (int, int)> byDay;
  final Money credit;
  final Money payment;

  static WeekSummary? fromApi(Object? raw, String currency) {
    if (raw is! List || raw.length != 7) return null;
    final byDay = <DateTime, (int, int)>{};
    var given = Money.zero(currency), received = Money.zero(currency);
    for (final row in raw) {
      if (row is! Map ||
          row['date'] is! String ||
          row['credit'] is! num ||
          row['payment'] is! num) {
        return null;
      }
      final date = DateTime.tryParse(row['date'] as String);
      if (date == null || byDay.containsKey(date)) return null;
      final credit = Money.fromApi(
        row['credit'],
        currency,
        minor: row['creditMinor'],
      );
      final payment = Money.fromApi(
        row['payment'],
        currency,
        minor: row['paymentMinor'],
      );
      byDay[date] = (credit.minor, payment.minor);
      given += credit;
      received += payment;
    }
    return WeekSummary(byDay, given, received);
  }

  factory WeekSummary.fromReport(Report report) {
    final byDay = <DateTime, (int, int)>{};
    for (final e in report.entries) {
      if (!e.countsAsActivity) continue;
      final k = DateTime(e.date.year, e.date.month, e.date.day);
      final (c, p) = byDay[k] ?? (0, 0);
      byDay[k] = e.type == EntryType.credit
          ? (c + e.amount.minor, p)
          : (c, p + e.amount.minor);
    }
    return WeekSummary(byDay, report.credit, report.payment);
  }
}

class Dashboard {
  const Dashboard({
    required this.totalCustomers,
    required this.totalEntries,
    required this.outstanding,
    required this.totalCredit,
    required this.totalPayment,
    required this.todayCredit,
    required this.todayPayment,
    required this.todayCount,
    required this.atRisk,
    this.customerSummary,
    this.week,
  });

  final int totalCustomers;
  final int totalEntries;
  final Money outstanding;
  final Money totalCredit;
  final Money totalPayment;
  final Money todayCredit;
  final Money todayPayment;
  final int todayCount;
  final List<Customer> atRisk;
  final DashboardCustomerSummary? customerSummary;
  final WeekSummary? week;

  factory Dashboard.fromJson(Map<String, dynamic> j, String c) {
    final today =
        (j['todaysActivity'] as Map?)?.cast<String, dynamic>() ?? const {};
    final summary = j['customerSummary'];
    return Dashboard(
      totalCustomers: (j['totalCustomers'] as num?)?.toInt() ?? 0,
      totalEntries: (j['totalTransactions'] as num?)?.toInt() ?? 0,
      outstanding: Money.fromApi(j['totalOutstanding'], c),
      totalCredit: Money.fromApi(j['totalCredit'], c),
      totalPayment: Money.fromApi(j['totalPayment'], c),
      todayCredit: Money.fromApi(today['credits'], c),
      todayPayment: Money.fromApi(today['payments'], c),
      todayCount: (today['count'] as num?)?.toInt() ?? 0,
      week: WeekSummary.fromApi(j['week'], c),
      customerSummary: summary is Map
          ? DashboardCustomerSummary.fromJson(
              summary.cast<String, dynamic>(),
              c,
            )
          : null,
      atRisk: ((j['highRiskCustomers'] as List?) ?? const [])
          .whereType<Map>()
          .map((m) => Customer.fromJson(m.cast<String, dynamic>(), c))
          .toList(),
    );
  }
}

/// Totals for the period just before a report's range.
class ReportComparison {
  const ReportComparison({
    required this.from,
    required this.to,
    required this.credit,
    required this.payment,
  });
  final DateTime? from;
  final DateTime? to;
  final Money credit;
  final Money payment;
}

class Report {
  const Report({
    required this.entries,
    required this.credit,
    required this.payment,
    required this.count,
  });
  final List<Entry> entries;
  final Money credit;
  final Money payment;
  final int count;
  Money get net => credit - payment;

  /// Restate activity after corrections but keep the complete statement.
  factory Report.fromEntries(List<Entry> entries, String currency) {
    var credit = Money.zero(currency), payment = Money.zero(currency);
    var count = 0;
    for (final entry in entries) {
      if (!entry.countsAsActivity) continue;
      count++;
      if (entry.type == EntryType.credit) {
        credit += entry.amount;
      } else {
        payment += entry.amount;
      }
    }
    return Report(
      entries: entries,
      credit: credit,
      payment: payment,
      count: count,
    );
  }
}
