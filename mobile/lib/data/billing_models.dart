import '../core/money.dart';

String? _s(Object? v) => v is String && v.trim().isNotEmpty ? v.trim() : null;
DateTime? _d(Object? v) => v is String ? DateTime.tryParse(v)?.toLocal() : null;

/// Quantities are thousandths on the server (1.5 kg = 1500). Shown without trailing zeros.
String fmtQty(num q) {
  final s = q.toStringAsFixed(3);
  return s.contains('.') ? s.replaceFirst(RegExp(r'\.?0+$'), '') : s;
}

/// GST rates the server accepts, in percent.
const gstRates = <num>[0, 0.1, 0.25, 1, 1.5, 3, 5, 6, 7.5, 12, 18, 28, 40];

/// Unit quantity codes used in GST returns.
const gstUnits = <String, String>{
  'NOS': 'Numbers',
  'PCS': 'Pieces',
  'KGS': 'Kilograms',
  'GMS': 'Grams',
  'LTR': 'Litres',
  'MLT': 'Millilitres',
  'MTR': 'Metres',
  'BOX': 'Box',
  'PAC': 'Packs',
  'DOZ': 'Dozens',
  'BAG': 'Bags',
  'BTL': 'Bottles',
  'CTN': 'Cartons',
  'SET': 'Sets',
  'PRS': 'Pairs',
  'TON': 'Tonnes',
  'UNT': 'Units',
  'OTH': 'Others',
};

/// GST state codes (place of supply).
const gstStates = <String, String>{
  '01': 'Jammu and Kashmir',
  '02': 'Himachal Pradesh',
  '03': 'Punjab',
  '04': 'Chandigarh',
  '05': 'Uttarakhand',
  '06': 'Haryana',
  '07': 'Delhi',
  '08': 'Rajasthan',
  '09': 'Uttar Pradesh',
  '10': 'Bihar',
  '11': 'Sikkim',
  '12': 'Arunachal Pradesh',
  '13': 'Nagaland',
  '14': 'Manipur',
  '15': 'Mizoram',
  '16': 'Tripura',
  '17': 'Meghalaya',
  '18': 'Assam',
  '19': 'West Bengal',
  '20': 'Jharkhand',
  '21': 'Odisha',
  '22': 'Chhattisgarh',
  '23': 'Madhya Pradesh',
  '24': 'Gujarat',
  '26': 'Dadra and Nagar Haveli and Daman and Diu',
  '27': 'Maharashtra',
  '29': 'Karnataka',
  '30': 'Goa',
  '31': 'Lakshadweep',
  '32': 'Kerala',
  '33': 'Tamil Nadu',
  '34': 'Puducherry',
  '35': 'Andaman and Nicobar Islands',
  '36': 'Telangana',
  '37': 'Andhra Pradesh',
  '38': 'Ladakh',
  '97': 'Other Territory',
};

class Item {
  const Item({
    required this.id,
    required this.name,
    this.sku,
    this.hsn,
    required this.unit,
    required this.gstRate,
    this.salePrice,
    this.purchasePrice,
    required this.stock,
    this.lowStockAlert,
    required this.lowStock,
    required this.trackStock,
    this.archived = false,
  });

  final String id;
  final String name;
  final String? sku;
  final String? hsn;
  final String unit;
  final num gstRate;
  final Money? salePrice;
  final Money? purchasePrice;
  final num stock;
  final num? lowStockAlert;
  final bool lowStock;
  final bool trackStock;
  final bool archived;

  factory Item.fromJson(Map<String, dynamic> j, String currency) => Item(
    id: '${j['id'] ?? ''}',
    name: _s(j['name']) ?? 'Item',
    sku: _s(j['sku']),
    hsn: _s(j['hsn']),
    unit: _s(j['unit']) ?? 'NOS',
    gstRate: (j['gstRate'] as num?) ?? 0,
    salePrice: j['salePrice'] == null
        ? null
        : Money.fromApi(j['salePrice'], currency, minor: j['salePriceMinor']),
    purchasePrice: j['purchasePrice'] == null
        ? null
        : Money.fromApi(
            j['purchasePrice'],
            currency,
            minor: j['purchasePriceMinor'],
          ),
    stock: (j['stock'] as num?) ?? 0,
    lowStockAlert: j['lowStockAlert'] as num?,
    lowStock: j['lowStock'] == true,
    trackStock: j['trackStock'] != false,
    archived: j['archived'] == true,
  );
}

class StockMovement {
  const StockMovement({
    required this.id,
    required this.type,
    required this.quantity,
    required this.balance,
    this.note,
    required this.date,
  });
  final String id;
  final String type;
  final num quantity;
  final num balance;
  final String? note;
  final DateTime date;

  String get label => switch (type) {
    'OPENING' => 'Opening stock',
    'PURCHASE' => 'Stock received',
    'SALE' => 'Sold',
    'SALE_RETURN' => 'Returned (invoice cancelled)',
    'ADJUST_IN' => 'Adjusted up',
    'ADJUST_OUT' => 'Adjusted down',
    _ => type,
  };

  factory StockMovement.fromJson(Map<String, dynamic> j) => StockMovement(
    id: '${j['id'] ?? ''}',
    type: '${j['type'] ?? ''}',
    quantity: (j['quantity'] as num?) ?? 0,
    balance: (j['balance'] as num?) ?? 0,
    note: _s(j['note']),
    date: _d(j['createdAt']) ?? _d(j['date']) ?? DateTime.now(),
  );
}

class ItemDetail {
  const ItemDetail(this.item, this.movements);
  final Item item;
  final List<StockMovement> movements;
}

class InvoiceLine {
  const InvoiceLine({
    required this.description,
    this.hsn,
    this.unit,
    required this.quantity,
    required this.unitPrice,
    required this.discount,
    required this.rate,
    required this.taxable,
    required this.cgst,
    required this.sgst,
    required this.igst,
    required this.tax,
    required this.total,
  });
  final String description;
  final String? hsn;
  final String? unit;
  final num quantity;
  final Money unitPrice, discount, taxable, cgst, sgst, igst, tax, total;
  final num rate;

  factory InvoiceLine.fromJson(Map<String, dynamic> j, String c) => InvoiceLine(
    description: _s(j['description']) ?? 'Item',
    hsn: _s(j['hsn']),
    unit: _s(j['unit']),
    quantity: (j['quantity'] as num?) ?? 0,
    unitPrice: Money.fromApi(j['unitPrice'], c),
    discount: Money.fromApi(j['discount'], c),
    rate: (j['taxRatePercentage'] as num?) ?? 0,
    taxable: Money.fromApi(j['subtotal'], c),
    cgst: Money.fromApi(j['cgst'], c),
    sgst: Money.fromApi(j['sgst'], c),
    igst: Money.fromApi(j['igst'], c),
    tax: Money.fromApi(j['taxAmount'], c),
    total: Money.fromApi(j['lineTotal'], c),
  );
}

class Party {
  const Party({
    this.name,
    this.phone,
    this.address,
    this.gstin,
    this.stateCode,
  });
  final String? name, phone, address, gstin, stateCode;
  factory Party.fromJson(Object? v) {
    final j = (v as Map?)?.cast<String, dynamic>() ?? const {};
    return Party(
      name: _s(j['name']),
      phone: _s(j['phone']),
      address: _s(j['address']),
      gstin: _s(j['gstin']),
      stateCode: _s(j['stateCode']),
    );
  }
}

class Invoice {
  const Invoice({
    required this.id,
    required this.number,
    required this.customerId,
    required this.issueDate,
    required this.dueDate,
    required this.currency,
    required this.isTaxInvoice,
    required this.isGst,
    required this.taxable,
    required this.cgst,
    required this.sgst,
    required this.igst,
    required this.tax,
    required this.roundOff,
    required this.total,
    this.amountInWords,
    required this.lines,
    required this.seller,
    required this.buyer,
    this.placeOfSupply,
    this.interState = false,
    this.taxInclusive = false,
    required this.cancelled,
    this.cancelReason,
    this.notes,
  });

  final String id, number, customerId, issueDate, dueDate, currency;
  final bool isTaxInvoice, isGst, interState, taxInclusive, cancelled;
  final Money taxable, cgst, sgst, igst, tax, roundOff, total;
  final String? amountInWords, placeOfSupply, cancelReason, notes;
  final List<InvoiceLine> lines;
  final Party seller, buyer;

  String get title => isTaxInvoice ? 'Tax Invoice' : 'Invoice';
  String get buyerName => buyer.name ?? 'Customer';

  factory Invoice.fromJson(Map<String, dynamic> j) {
    final c = (_s(j['currency']) ?? 'INR').toUpperCase();
    final gst = (j['gst'] as Map?)?.cast<String, dynamic>();
    final buyer = Party.fromJson(j['buyer']);
    return Invoice(
      id: '${j['id'] ?? ''}',
      number: _s(j['invoiceNumber']) ?? '',
      customerId: '${j['customerId'] ?? ''}',
      issueDate: '${j['issueDate'] ?? ''}',
      dueDate: '${j['dueDate'] ?? ''}',
      currency: c,
      isTaxInvoice: j['documentType'] == 'TAX_INVOICE',
      isGst: j['taxMode'] == 'GST',
      taxable: Money.fromApi(j['taxableAmount'] ?? j['subtotalAmount'], c),
      cgst: Money.fromApi(j['cgstAmount'], c),
      sgst: Money.fromApi(j['sgstAmount'], c),
      igst: Money.fromApi(j['igstAmount'], c),
      tax: Money.fromApi(j['taxAmount'], c),
      roundOff: Money.fromApi(j['roundOff'], c),
      total: Money.fromApi(j['totalAmount'], c, minor: j['totalAmountMinor']),
      amountInWords: _s(j['amountInWords']),
      lines: ((j['lines'] as List?) ?? const [])
          .whereType<Map>()
          .map((m) => InvoiceLine.fromJson(m.cast<String, dynamic>(), c))
          .toList(),
      seller: Party.fromJson(j['seller']),
      buyer: buyer.name == null
          ? Party(
              name: _s(j['customerName']),
              phone: buyer.phone,
              gstin: buyer.gstin,
            )
          : buyer,
      placeOfSupply: _s(gst?['placeOfSupply']),
      interState: gst?['interState'] == true,
      taxInclusive: gst?['taxInclusive'] == true,
      cancelled: j['status'] == 'CANCELLED',
      cancelReason: _s(j['cancelReason']),
      notes: _s(j['notes']),
    );
  }
}

/// A line on the new-invoice form, sent to the server as typed (exact decimals).
class DraftLine {
  DraftLine({
    this.item,
    this.description = '',
    this.hsn = '',
    this.quantity = '1',
    this.unitPrice = '',
    this.discount = '',
    this.gstRate = 18,
  });
  Item? item;
  String description, hsn, quantity, unitPrice, discount;
  num gstRate;

  Map<String, dynamic> toJson({required bool gst}) => {
    if (item != null) 'itemId': item!.id,
    if (description.trim().isNotEmpty) 'description': description.trim(),
    if (hsn.trim().isNotEmpty) 'hsn': hsn.trim(),
    'quantity': quantity.trim(),
    'unitPrice': unitPrice.trim().isEmpty ? '0' : unitPrice.trim(),
    'discount': discount.trim().isEmpty ? '0' : discount.trim(),
    gst ? 'gstRate' : 'taxRatePercentage': gstRate,
  };
}

/// GST profile of the business (Settings › GST details).
class GstProfile {
  const GstProfile({
    this.gstin,
    this.stateCode,
    this.address,
    this.invoicePrefix = 'INV',
    this.roundOff = true,
  });
  final String? gstin, stateCode, address;
  final String invoicePrefix;
  final bool roundOff;
  bool get registered => gstin != null;

  factory GstProfile.fromJson(Map<String, dynamic> j) => GstProfile(
    gstin: _s(j['gstin']),
    stateCode: _s(j['stateCode']),
    address: _s(j['address']),
    invoicePrefix: _s(j['invoicePrefix']) ?? 'INV',
    roundOff: j['invoiceRoundOff'] != false,
  );
}

/// Quantity as typed → thousandths (1.5 → 1500). Null if not a positive number with ≤ 3 decimals.
int? parseQtyMilli(String input) {
  final m = RegExp(r'^(\d+)(?:\.(\d{0,3}))?$').firstMatch(input.trim());
  if (m == null) return null;
  final v =
      int.parse(m.group(1)!) * 1000 +
      int.parse((m.group(2) ?? '').padRight(3, '0'));
  return v > 0 ? v : null;
}
