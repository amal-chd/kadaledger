import 'dart:convert';

import 'package:crypto/crypto.dart' show Digest;
import 'package:flutter_test/flutter_test.dart';
import 'package:kada_ledger/core/app_lock.dart';
import 'package:kada_ledger/core/gst_math.dart';
import 'package:kada_ledger/data/billing_models.dart';
import 'package:kada_ledger/data/models.dart';

String _hex(String b64) => Digest(base64Decode(b64)).toString();

void main() {
  group('PIN hashing (PBKDF2-HMAC-SHA256)', () {
    final salt = base64Encode(utf8.encode('salt'));
    test('matches the published PBKDF2-HMAC-SHA256 test vectors', () {
      expect(
        _hex(PinHasher.hash('password', salt, rounds: 1)),
        '120fb6cffcf8b32c43e7225256c4f837a86548c92ccc35480805987cb70be17b',
      );
      expect(
        _hex(PinHasher.hash('password', salt, rounds: 2)),
        'ae4d0c95af6b46d32d0adff928f06dd02a303f8ef3c251dfd6e2d85a95474c43',
      );
    });
    test('verify accepts the right PIN only; salts differ', () {
      final s = PinHasher.newSalt();
      final h = PinHasher.hash('4826', s, rounds: 50);
      expect(PinHasher.verify('4826', s, h, rounds: 50), isTrue);
      expect(PinHasher.verify('4827', s, h, rounds: 50), isFalse);
      expect(PinHasher.newSalt(), isNot(PinHasher.newSalt()));
    });
    test('PIN must be 4-6 digits', () {
      expect(PinHasher.isValidPin('1234'), isTrue);
      expect(PinHasher.isValidPin('123456'), isTrue);
      expect(PinHasher.isValidPin('123'), isFalse);
      expect(PinHasher.isValidPin('12a4'), isFalse);
      expect(PinHasher.isValidPin('1234567'), isFalse);
    });
  });

  test('wrong-PIN cooldown: 4 free, then 30 s doubling, capped at 1 hour', () {
    expect(LockoutPolicy.cooldownAfter(4), Duration.zero);
    expect(LockoutPolicy.cooldownAfter(5), const Duration(seconds: 30));
    expect(LockoutPolicy.cooldownAfter(6), const Duration(seconds: 60));
    expect(LockoutPolicy.cooldownAfter(12), const Duration(hours: 1));
    expect(LockoutPolicy.cooldownAfter(40), const Duration(hours: 1));
  });

  group('GST preview matches the server (same cases as tests/gst.test.ts)', () {
    const lines = [
      GstLineIn(qtyMilli: 2000, unitPriceMinor: 125000, rateBp: 500),
      GstLineIn(
        qtyMilli: 1500,
        unitPriceMinor: 19999,
        discountMinor: 1000,
        rateBp: 1800,
      ),
    ];
    test('intra-state: CGST = SGST, per-line rounding', () {
      final r = computeGst(lines, sellerState: '32', placeOfSupply: '32');
      expect(r.interState, isFalse);
      expect(r.taxable, 278999);
      expect(r.cgst, 6250 + 2610);
      expect(r.sgst, r.cgst);
      expect(r.total, 296719);
    });
    test('inter-state: IGST', () {
      final r = computeGst(lines, sellerState: '32', placeOfSupply: '29');
      expect(r.igst, 12500 + 5220);
      expect(r.cgst + r.sgst, 0);
    });
    test('tax-inclusive: customer pays exactly the printed price', () {
      final a = computeGst(
        const [GstLineIn(qtyMilli: 1000, unitPriceMinor: 11800, rateBp: 1800)],
        sellerState: '32',
        placeOfSupply: '32',
        taxInclusive: true,
      );
      expect((a.taxable, a.cgst, a.total), (10000, 900, 11800));
      final b = computeGst(
        const [GstLineIn(qtyMilli: 3000, unitPriceMinor: 9999, rateBp: 500)],
        sellerState: '32',
        placeOfSupply: '32',
        taxInclusive: true,
      );
      expect(b.total, 29997);
    });
    test('round-off to the rupee (down and up)', () {
      final down = computeGst(
        lines,
        sellerState: '32',
        placeOfSupply: '32',
        roundOff: true,
      );
      expect((down.roundOff, down.total), (-19, 296700));
      // Emulator case: 2 × 325.50 @5% + 49.99 @18% = 742.55 → 743.00
      final up = computeGst(
        const [
          GstLineIn(qtyMilli: 2000, unitPriceMinor: 32550, rateBp: 500),
          GstLineIn(qtyMilli: 1000, unitPriceMinor: 4999, rateBp: 1800),
        ],
        sellerState: '32',
        placeOfSupply: '32',
        roundOff: true,
      );
      expect((up.cgst, up.roundOff, up.total), (2078, 45, 74300));
    });
  });

  test('GSTIN check digit', () {
    expect(gstinState('27aapfu0939f1zv'), '27');
    expect(gstinState('27AAPFU0939F1ZW'), isNull);
    expect(gstinState('27AAPFU0939F1Z'), isNull);
  });

  test('quantities parse to thousandths, strictly', () {
    expect(parseQtyMilli('1.5'), 1500);
    expect(parseQtyMilli('2'), 2000);
    expect(parseQtyMilli('0.125'), 125);
    expect(parseQtyMilli('0'), isNull);
    expect(parseQtyMilli('1.2345'), isNull);
    expect(parseQtyMilli('1,000'), isNull);
    expect(fmtQty(1.5), '1.5');
    expect(fmtQty(24), '24');
  });

  test('invoice JSON → exact money, GST split, cancelled state', () {
    final inv = Invoice.fromJson({
      'id': 'inv_1',
      'invoiceNumber': 'DK/26-27/0001',
      'customerId': 'c1',
      'issueDate': '2026-11-22',
      'dueDate': '2026-11-22',
      'currency': 'INR',
      'documentType': 'TAX_INVOICE',
      'taxMode': 'GST',
      'taxableAmount': 975,
      'cgstAmount': 24.38,
      'sgstAmount': 24.38,
      'igstAmount': 0,
      'taxAmount': 48.76,
      'roundOff': 0.24,
      'totalAmount': 1024,
      'totalAmountMinor': '102400',
      'amountInWords': 'Rupees One Thousand Twenty Four Only',
      'gst': {'placeOfSupply': '32', 'interState': false},
      'seller': {'name': 'Demo Kirana Store', 'gstin': '32ABCDE1234F1Z9'},
      'buyer': {'name': 'Asha Nair'},
      'status': 'CANCELLED',
      'cancelReason': 'Returned',
      'lines': [
        {
          'description': 'Matta rice 5 kg',
          'hsn': '1006',
          'unit': 'BAG',
          'quantity': 3,
          'unitPrice': 325,
          'discount': 0,
          'taxRatePercentage': 5,
          'subtotal': 975,
          'cgst': 24.38,
          'sgst': 24.38,
          'igst': 0,
          'taxAmount': 48.76,
          'lineTotal': 1023.76,
        },
      ],
    });
    expect(inv.title, 'Tax Invoice');
    expect(inv.total.minor, 102400);
    expect(inv.cgst.minor, 2438);
    expect(inv.roundOff.minor, 24);
    expect(inv.cancelled, isTrue);
    expect(inv.lines.single.total.minor, 102376);
    expect(inv.buyerName, 'Asha Nair');
  });

  test('item JSON uses minor-unit prices when present; attachments parse', () {
    final i = Item.fromJson({
      'id': 'it',
      'name': 'Oil',
      'unit': 'BTL',
      'gstRate': 5,
      'salePrice': 210,
      'salePriceMinor': '21000',
      'stock': 6,
      'lowStockAlert': 8,
      'lowStock': true,
    }, 'INR');
    expect(
      (i.salePrice!.minor, i.stock, i.lowStock, i.trackStock),
      (21000, 6, true, true),
    );
    final a = Attachment.listFrom([
      {
        'id': 'a1',
        'name': 'bill.jpg',
        'contentType': 'image/jpeg',
        'size': 2048,
      },
      {'name': 'no id'},
    ]);
    expect(a.length, 1);
    expect(a.single.isImage, isTrue);
  });

  test('draft line sends amounts exactly as typed', () {
    final l = DraftLine(
      description: 'Rice',
      quantity: '1.5',
      unitPrice: '325.50',
      gstRate: 5,
    );
    expect(l.toJson(gst: true), {
      'description': 'Rice',
      'quantity': '1.5',
      'unitPrice': '325.50',
      'discount': '0',
      'gstRate': 5,
    });
    expect(l.toJson(gst: false)['taxRatePercentage'], 5);
  });
}
