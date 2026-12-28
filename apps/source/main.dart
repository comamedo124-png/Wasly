import 'package:flutter/material.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'package:webview_flutter/webview_flutter.dart';

const _url = String.fromEnvironment('SUPABASE_URL', defaultValue: 'https://cefoaftjqubxjeyhwnxm.supabase.co');
const _key = String.fromEnvironment('SUPABASE_PUBLISHABLE_KEY', defaultValue: 'sb_publishable_7OHpAu3Xtc2iAuWf-uggFw_7GsWX4rX');
const _role = String.fromEnvironment('APP_ROLE', defaultValue: 'customer');

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await Supabase.initialize(url: _url, publishableKey: _key, debug: false);
  runApp(const WaslyApp());
}

class WaslyApp extends StatefulWidget {
  const WaslyApp({super.key});
  @override
  State<WaslyApp> createState() => _WaslyAppState();
}

class _WaslyAppState extends State<WaslyApp> {
  final db = Supabase.instance.client;
  User? user;
  String? error;
  bool busy = true;
  List<Map<String, dynamic>> shops = [], products = [], orders = [];
  final Map<String, int> cart = {};
  String? cartShop;
  int tab = 0;

  String get title => _role == 'driver' ? 'وصلّي للمندوب' : _role == 'merchant' ? 'وصلّي للتاجر' : 'وصلّي';

  @override
  void initState() { super.initState(); boot(); }

  String friendly(Object e) {
    final s = e.toString();
    if (s.contains('Invalid login credentials')) return 'البريد الإلكتروني أو كلمة المرور غير صحيحة.';
    if (s.contains('row-level security')) return 'الحساب لا يملك صلاحية تنفيذ هذا الإجراء.';
    if (s.contains('Anonymous Sign-ins')) return s;
    return s.replaceFirst('Exception: ', '');
  }

  Future<void> boot() async {
    try {
      if (_role == 'customer') {
        // Customer experience is the exact live Wasly homepage inside WebView.
        // The website owns its Supabase guest session and persistent cart.
      } else if (db.auth.currentSession != null) {
        await verifyRole();
      }
      if (user != null) await loadData();
    } catch (e) { error = friendly(e); }
    finally { if (mounted) setState(() => busy = false); }
  }

  Future<void> verifyRole() async {
    final u = db.auth.currentUser;
    if (u == null) throw Exception('سجّل الدخول أولاً.');
    final p = await db.from('sh_profiles').select('role').eq('id', u.id).maybeSingle();
    if (p?['role'] != _role) {
      await db.auth.signOut();
      user = null;
      throw Exception(_role == 'driver' ? 'الحساب غير معتمد كمندوب.' : 'الحساب غير معتمد كتاجر.');
    }
    user = u;
  }

  Future<void> login(String email, String password) async {
    setState(() { busy = true; error = null; });
    try {
      await db.auth.signOut();
      final r = await db.auth.signInWithPassword(email: email.trim(), password: password);
      if (r.user == null) throw Exception('تعذر تسجيل الدخول.');
      await verifyRole();
      await loadData();
    } catch (e) { error = friendly(e); }
    finally { if (mounted) setState(() => busy = false); }
  }

  Future<void> loadData() async {
    final u = db.auth.currentUser;
    if (u == null) return;
    if (_role == 'customer') {
      final s = await db.from('sh_shops').select('*').eq('status', 'approved').eq('is_open', true).order('created_at', ascending: false);
      final p = await db.from('ws_products').select('*').eq('is_available', true).gt('stock_quantity', 0).order('created_at', ascending: false);
      shops = List<Map<String, dynamic>>.from(s);
      products = List<Map<String, dynamic>>.from(p);
      final o = await db.from('ws_orders').select('*,ws_order_items(*)').eq('customer_id', u.id).order('created_at', ascending: false).limit(100);
      orders = List<Map<String, dynamic>>.from(o);
    } else if (_role == 'driver') {
      final o = await db.from('ws_orders').select('*,sh_shops(name),ws_order_items(*)').eq('courier_id', u.id).order('created_at', ascending: false).limit(100);
      orders = List<Map<String, dynamic>>.from(o);
    } else if (_role == 'merchant') {
      final s = await db.from('sh_shops').select('id,name').eq('created_by', u.id);
      shops = List<Map<String, dynamic>>.from(s);
      final ids = shops.map((x) => x['id']).toList();
      if (ids.isEmpty) { products = []; orders = []; return; }
      final p = await db.from('ws_products').select('*').inFilter('shop_id', ids).order('created_at', ascending: false);
      final o = await db.from('ws_orders').select('*,sh_shops(name),ws_order_items(*)').inFilter('shop_id', ids).order('created_at', ascending: false).limit(100);
      products = List<Map<String, dynamic>>.from(p);
      orders = List<Map<String, dynamic>>.from(o);
    }
  }

  Future<void> refresh() async {
    setState(() => busy = true);
    try { await loadData(); error = null; }
    catch (e) { error = friendly(e); }
    finally { if (mounted) setState(() => busy = false); }
  }

  Future<void> placeOrder(String name, String phone, String address, String notes) async {
    if (cart.isEmpty || cartShop == null) return;
    setState(() => busy = true);
    try {
      final items = cart.entries.map((e) => {'product_id': e.key, 'quantity': e.value}).toList();
      final number = await db.rpc('ws_place_order', params: {
        'p_shop_id': cartShop, 'p_customer_name': name.trim(), 'p_customer_phone': phone.trim(),
        'p_delivery_address': address.trim(), 'p_delivery_details': '', 'p_payment_method': 'cash',
        'p_notes': notes.trim(), 'p_items': items, 'p_coupon_code': null,
      });
      cart.clear(); cartShop = null; await loadData();
      if (mounted) {
        Navigator.pop(context);
        setState(() => tab = 1);
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('تم تسجيل الطلب: $number')));
      }
    } catch (e) {
      error = friendly(e);
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(error!)));
    } finally { if (mounted) setState(() => busy = false); }
  }

  Future<void> changeStatus(Map<String, dynamic> order, String next) async {
    setState(() => busy = true);
    try {
      final old = order['status'].toString();
      await db.from('ws_orders').update({'status': next, 'updated_at': DateTime.now().toUtc().toIso8601String()}).eq('id', order['id']);
      await db.from('ws_order_events').insert({
        'order_id': order['id'], 'actor_id': db.auth.currentUser!.id,
        'old_status': old, 'new_status': next, 'note': 'تحديث من تطبيق وصلّي',
      });
      await loadData(); error = null;
    } catch (e) { error = friendly(e); }
    finally { if (mounted) setState(() => busy = false); }
  }

  Future<void> addProduct(String shopId, String name, String rawPrice, String rawStock, String rawImageUrl) async {
    final price = double.tryParse(rawPrice);
    final stock = int.tryParse(rawStock);
    final imageUrl = rawImageUrl.trim();
    final parsedImage = Uri.tryParse(imageUrl);
    final validImage = parsedImage != null && (parsedImage.scheme == 'https' || parsedImage.scheme == 'http') && parsedImage.host.isNotEmpty;
    if (name.trim().length < 2 || price == null || price <= 0 || stock == null || stock < 0) {
      throw Exception('أدخل اسم المنتج وسعرًا وكمية مخزون صحيحة.');
    }
    if (imageUrl.isNotEmpty && !validImage) throw Exception('رابط الصورة غير صحيح؛ استخدم رابط HTTPS أو HTTP.');
    await db.from('ws_products').insert({
      'shop_id': shopId,
      'name': name.trim(),
      'price': price,
      'description': '',
      'image_url': validImage ? imageUrl : null,
      'stock_quantity': stock,
      'is_available': stock > 0 && validImage,
    });
    await loadData();
    if (mounted) setState(() {});
  }

  Future<void> toggleProduct(Map<String, dynamic> p) async {
    final enable = !(p['is_available'] == true);
    final stock = int.tryParse(p['stock_quantity']?.toString() ?? '') ?? 0;
    final image = Uri.tryParse(p['image_url']?.toString() ?? '');
    if (enable && (stock < 1 || image == null || !['http', 'https'].contains(image.scheme) || image.host.isEmpty)) {
      throw Exception('لا يمكن إتاحة المنتج قبل إضافة صورة صحيحة وكمية مخزون أكبر من صفر.');
    }
    await db.from('ws_products').update({'is_available': enable, 'updated_at': DateTime.now().toUtc().toIso8601String()}).eq('id', p['id']);
    await loadData();
    if (mounted) setState(() {});
  }

  Future<void> updateProduct(Map<String, dynamic> product, String name, String rawPrice, String rawStock, String rawImage) async {
    final price = double.tryParse(rawPrice);
    final stock = int.tryParse(rawStock);
    final imageUrl = rawImage.trim();
    final image = Uri.tryParse(imageUrl);
    final validImage = image != null && ['http', 'https'].contains(image.scheme) && image.host.isNotEmpty;
    if (name.trim().length < 2 || price == null || price <= 0 || stock == null || stock < 0) {
      throw Exception('راجع اسم المنتج والسعر والكمية.');
    }
    if (imageUrl.isNotEmpty && !validImage) throw Exception('رابط الصورة غير صحيح.');
    final available = product['is_available'] == true && stock > 0 && validImage;
    await db.from('ws_products').update({
      'name': name.trim(),
      'price': price,
      'stock_quantity': stock,
      'image_url': validImage ? imageUrl : null,
      'is_available': available,
      'updated_at': DateTime.now().toUtc().toIso8601String(),
    }).eq('id', product['id']);
    await loadData();
    if (mounted) setState(() {});
  }

  Future<void> logout() async {
    await db.auth.signOut();
    user = null;
    if (_role == 'customer') {
      await db.auth.signInAnonymously();
      user = db.auth.currentUser;
      await loadData();
    } else { orders = []; products = []; }
    if (mounted) setState(() {});
  }

  String money(dynamic n) => '${(num.tryParse(n?.toString() ?? '') ?? 0).toStringAsFixed(2)} ج.م';
  String status(String s) => switch (s) {
    'pending' => 'قيد الانتظار', 'accepted' => 'تم القبول', 'preparing' => 'جاري التحضير',
    'ready' => 'جاهز للاستلام', 'on_the_way' => 'في الطريق', 'delivered' => 'تم التسليم',
    'cancelled' => 'ملغي', _ => s,
  };

  @override
  Widget build(BuildContext context) => MaterialApp(
    debugShowCheckedModeBanner: false,
    title: title,
    theme: ThemeData(useMaterial3: true, colorScheme: ColorScheme.fromSeed(seedColor: const Color(0xff059669)), scaffoldBackgroundColor: const Color(0xfff7faf9)),
    home: Directionality(
      textDirection: TextDirection.rtl,
      child: busy && user == null
        ? const Scaffold(body: Center(child: CircularProgressIndicator()))
        : _role != 'customer' && user == null
          ? LoginPage(onLogin: login, busy: busy, error: error, driver: _role == 'driver')
          : home(),
    ),
  );

  Widget home() {
    if (_role == 'customer') return const WaslyCustomerWebHome();
    return Scaffold(
      appBar: AppBar(
        title: Text(title, style: const TextStyle(fontWeight: FontWeight.w800)),
        actions: [
          IconButton(onPressed: busy ? null : refresh, icon: const Icon(Icons.refresh)),
          IconButton(onPressed: logout, icon: const Icon(Icons.logout)),
        ],
      ),
      body: Column(children: [
        if (error != null) Padding(padding: const EdgeInsets.all(10), child: Text(error!, style: const TextStyle(color: Colors.red))),
        Expanded(child: staffBody()),
      ]),
    );
  }

  Widget customerBody() {
    if (tab == 1) return orderList(customer: true);
    if (shops.isEmpty) return const Center(child: Text('لا توجد متاجر معتمدة حاليًا.'));
    return RefreshIndicator(
      onRefresh: refresh,
      child: ListView(padding: const EdgeInsets.fromLTRB(12, 8, 12, 90), children: [
        const Text('اختار متجرك واطلب بسهولة', style: TextStyle(fontSize: 19, fontWeight: FontWeight.w800)),
        const SizedBox(height: 12),
        ...shops.map((shop) {
          final list = products.where((p) => p['shop_id'] == shop['id']).toList();
          return Card(
            clipBehavior: Clip.antiAlias,
            margin: const EdgeInsets.only(bottom: 12),
            child: ExpansionTile(
              title: Text(shop['name']?.toString() ?? 'متجر', style: const TextStyle(fontWeight: FontWeight.bold)),
              subtitle: Text('التوصيل ${money(shop['delivery_fee'])}'),
              children: list.isEmpty ? [const ListTile(title: Text('لا توجد منتجات متاحة'))] : list.map((p) => ListTile(
                leading: (p['image_url']?.toString() ?? '').trim().isEmpty
                    ? const Icon(Icons.shopping_bag_outlined)
                    : ClipRRect(
                        borderRadius: BorderRadius.circular(8),
                        child: Image.network(
                          p['image_url'].toString(),
                          width: 54,
                          height: 54,
                          fit: BoxFit.cover,
                          errorBuilder: (_, __, ___) => const Icon(Icons.image_not_supported),
                        ),
                      ),
                title: Text(p['name'].toString()),
                subtitle: Text(money(p['price'])),
                trailing: IconButton(
                  icon: const Icon(Icons.add_circle, color: Color(0xff059669)),
                  onPressed: () {
                    if (cartShop != null && cartShop != shop['id'].toString()) {
                      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('أكمل طلب المتجر الحالي أولاً.')));
                      return;
                    }
                    setState(() { cartShop = shop['id'].toString(); final id = p['id'].toString(); cart[id] = (cart[id] ?? 0) + 1; });
                  },
                ),
              )).toList(),
            ),
          );
        }),
      ]),
    );
  }

  Widget staffBody() {
    if (_role == 'merchant') {
      return DefaultTabController(
        length: 2,
        child: Column(children: [
          const TabBar(tabs: [Tab(text: 'الطلبات'), Tab(text: 'المنتجات')]),
          Expanded(child: TabBarView(children: [orderList(customer: false), merchantProducts()])),
        ]),
      );
    }
    return orderList(customer: false);
  }

  Widget orderList({required bool customer}) {
    if (orders.isEmpty) return Center(child: Text(customer ? 'لا توجد طلبات حتى الآن.' : 'لا توجد طلبات مسندة حاليًا.'));
    return RefreshIndicator(
      onRefresh: refresh,
      child: ListView.builder(
        padding: const EdgeInsets.all(12),
        itemCount: orders.length,
        itemBuilder: (context, i) {
          final o = orders[i];
          final st = o['status']?.toString() ?? 'pending';
          final items = List<Map<String, dynamic>>.from(o['ws_order_items'] ?? const []);
          return Card(
            margin: const EdgeInsets.only(bottom: 12),
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(o['order_number']?.toString() ?? 'طلب', style: const TextStyle(fontWeight: FontWeight.w800)),
                const SizedBox(height: 6),
                Text('العميل: ${o['customer_name'] ?? ''} · ${o['customer_phone'] ?? ''}'),
                Text('العنوان: ${o['delivery_address'] ?? ''}'),
                Text('الإجمالي: ${money(o['total'])}', style: const TextStyle(fontWeight: FontWeight.bold)),
                const Divider(),
                ...items.map((x) => Text('${x['quantity']} × ${x['product_name']}')),
                const SizedBox(height: 8),
                Row(children: [
                  Chip(label: Text(status(st))),
                  const Spacer(),
                  if (!customer) ...statusActions(o, st),
                ]),
              ]),
            ),
          );
        },
      ),
    );
  }

  List<Widget> statusActions(Map<String, dynamic> o, String st) {
    if (_role == 'driver' && st == 'ready') return [FilledButton(onPressed: busy ? null : () => changeStatus(o, 'on_the_way'), child: const Text('استلام الطلب'))];
    if (_role == 'driver' && st == 'on_the_way') return [FilledButton(onPressed: busy ? null : () => changeStatus(o, 'delivered'), child: const Text('تم التوصيل'))];
    final next = st == 'pending' ? 'accepted' : st == 'accepted' ? 'preparing' : st == 'preparing' ? 'ready' : null;
    if (_role == 'merchant' && next != null) return [FilledButton(onPressed: busy ? null : () => changeStatus(o, next), child: Text(status(next)))];
    return [];
  }

  Widget merchantProducts() => ListView(
    padding: const EdgeInsets.all(12),
    children: [
      Align(alignment: Alignment.centerLeft, child: FilledButton.icon(onPressed: shops.isEmpty ? null : productDialog, icon: const Icon(Icons.add), label: const Text('إضافة منتج'))),
      const SizedBox(height: 8),
      ...products.map((p) {
        final stock = int.tryParse(p['stock_quantity']?.toString() ?? '') ?? 0;
        final hasImage = (p['image_url']?.toString() ?? '').trim().isNotEmpty;
        return Card(child: ListTile(
          leading: hasImage
              ? ClipRRect(borderRadius: BorderRadius.circular(8), child: Image.network(p['image_url'].toString(), width: 52, height: 52, fit: BoxFit.cover, errorBuilder: (_, __, ___) => const Icon(Icons.image_not_supported)))
              : const Icon(Icons.image_not_supported),
          title: Text(p['name'].toString()),
          subtitle: Text('${money(p['price'])} · المخزون: $stock'),
          trailing: Wrap(mainAxisSize: MainAxisSize.min, children: [
            IconButton(tooltip: 'تعديل المنتج', onPressed: busy ? null : () => editProductDialog(p), icon: const Icon(Icons.edit_outlined)),
            Switch(
              value: p['is_available'] == true,
              onChanged: busy || (p['is_available'] != true && (stock < 1 || !hasImage)) ? null : (_) => toggleProduct(p),
            ),
          ]),
        ));
      }),
    ],
  );

  Future<void> checkout() async {
    final name = TextEditingController(), phone = TextEditingController(), address = TextEditingController(), notes = TextEditingController();
    await showDialog<void>(context: context, builder: (context) => AlertDialog(
      title: const Text('تأكيد الطلب'),
      content: SingleChildScrollView(child: Column(mainAxisSize: MainAxisSize.min, children: [
        TextField(controller: name, decoration: const InputDecoration(labelText: 'الاسم بالكامل')),
        TextField(controller: phone, keyboardType: TextInputType.phone, decoration: const InputDecoration(labelText: 'رقم الهاتف')),
        TextField(controller: address, decoration: const InputDecoration(labelText: 'عنوان التوصيل')),
        TextField(controller: notes, decoration: const InputDecoration(labelText: 'ملاحظات اختيارية')),
        const SizedBox(height: 8), const Text('الدفع نقدًا عند الاستلام'),
      ])),
      actions: [
        TextButton(onPressed: () => Navigator.pop(context), child: const Text('إلغاء')),
        FilledButton(onPressed: busy ? null : () {
          if (name.text.trim().length < 2 || phone.text.replaceAll(RegExp(r'\D'), '').length < 8 || address.text.trim().length < 5) {
            ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('أكمل بيانات العميل والعنوان.')));
            return;
          }
          placeOrder(name.text, phone.text, address.text, notes.text);
        }, child: const Text('إرسال الطلب')),
      ],
    ));
  }

  Future<void> editProductDialog(Map<String, dynamic> product) async {
    final name = TextEditingController(text: product['name']?.toString() ?? '');
    final price = TextEditingController(text: product['price']?.toString() ?? '');
    final stock = TextEditingController(text: product['stock_quantity']?.toString() ?? '0');
    final image = TextEditingController(text: product['image_url']?.toString() ?? '');
    await showDialog<void>(context: context, builder: (context) => AlertDialog(
      title: const Text('تعديل بيانات المنتج'),
      content: SingleChildScrollView(child: Column(mainAxisSize: MainAxisSize.min, children: [
        TextField(controller: name, decoration: const InputDecoration(labelText: 'اسم المنتج')),
        TextField(controller: price, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: const InputDecoration(labelText: 'السعر بالجنيه')),
        TextField(controller: stock, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'الكمية في المخزون')),
        TextField(controller: image, keyboardType: TextInputType.url, decoration: const InputDecoration(labelText: 'رابط الصورة')),
      ])),
      actions: [
        TextButton(onPressed: () => Navigator.pop(context), child: const Text('إلغاء')),
        FilledButton(onPressed: busy ? null : () async {
          try {
            await updateProduct(product, name.text, price.text, stock.text, image.text);
            if (context.mounted) Navigator.pop(context);
          } catch (e) {
            if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(friendly(e))));
          }
        }, child: const Text('حفظ التعديلات')),
      ],
    ));
  }

  Future<void> productDialog() async {
    if (shops.isEmpty) return;
    final name = TextEditingController(), price = TextEditingController(), stock = TextEditingController(text: '0'), imageUrl = TextEditingController();
    String shopId = shops.first['id'].toString();
    await showDialog<void>(context: context, builder: (context) => StatefulBuilder(builder: (context, setDialog) => AlertDialog(
      title: const Text('إضافة منتج'),
      content: Column(mainAxisSize: MainAxisSize.min, children: [
        DropdownButtonFormField<String>(
          value: shopId,
          items: shops.map((s) => DropdownMenuItem(value: s['id'].toString(), child: Text(s['name'].toString()))).toList(),
          onChanged: (v) => setDialog(() => shopId = v!),
          decoration: const InputDecoration(labelText: 'المتجر'),
        ),
        TextField(controller: name, decoration: const InputDecoration(labelText: 'اسم المنتج')),
        TextField(controller: price, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: const InputDecoration(labelText: 'السعر بالجنيه')),
        TextField(controller: stock, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'الكمية في المخزون')),
        TextField(controller: imageUrl, keyboardType: TextInputType.url, decoration: const InputDecoration(labelText: 'رابط صورة المنتج (HTTPS)')),
      ]),
      actions: [
        TextButton(onPressed: () => Navigator.pop(context), child: const Text('إلغاء')),
        FilledButton(onPressed: busy ? null : () async {
          try { await addProduct(shopId, name.text, price.text, stock.text, imageUrl.text); if (context.mounted) Navigator.pop(context); }
          catch (e) { if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(friendly(e)))); }
        }, child: const Text('حفظ')),
      ],
    )));
  }
}

class WaslyCustomerWebHome extends StatefulWidget {
  const WaslyCustomerWebHome({super.key});

  @override
  State<WaslyCustomerWebHome> createState() => _WaslyCustomerWebHomeState();
}

class _WaslyCustomerWebHomeState extends State<WaslyCustomerWebHome> {
  static const homepage = 'https://wasly-platform.pages.dev/';
  late final WebViewController controller;
  int progress = 0;
  String? loadError;

  @override
  void initState() {
    super.initState();
    controller = WebViewController()
      ..setJavaScriptMode(JavaScriptMode.unrestricted)
      ..setBackgroundColor(const Color(0xfff3f7f7))
      ..setNavigationDelegate(NavigationDelegate(
        onProgress: (value) {
          if (mounted) setState(() => progress = value);
        },
        onPageStarted: (_) {
          if (mounted) setState(() { loadError = null; progress = 0; });
        },
        onPageFinished: (_) {
          if (mounted) setState(() => progress = 100);
        },
        onWebResourceError: (error) {
          if ((error.isForMainFrame ?? false) && mounted) {
            setState(() => loadError = 'تعذر فتح وصلّي. تحقق من اتصال الإنترنت ثم أعد المحاولة.');
          }
        },
      ))
      ..loadRequest(Uri.parse(homepage));
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    body: SafeArea(
      child: Stack(children: [
        WebViewWidget(controller: controller),
        if (progress < 100 && loadError == null)
          Align(alignment: Alignment.topCenter, child: LinearProgressIndicator(value: progress == 0 ? null : progress / 100)),
        if (loadError != null)
          ColoredBox(
            color: const Color(0xfff3f7f7),
            child: Center(
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Column(mainAxisSize: MainAxisSize.min, children: [
                  const Icon(Icons.wifi_off_rounded, size: 48, color: Color(0xff0f766e)),
                  const SizedBox(height: 12),
                  Text(loadError!, textAlign: TextAlign.center),
                  const SizedBox(height: 16),
                  FilledButton.icon(
                    onPressed: () { setState(() { loadError = null; progress = 0; }); controller.reload(); },
                    icon: const Icon(Icons.refresh),
                    label: const Text('إعادة المحاولة'),
                  ),
                ]),
              ),
            ),
          ),
      ]),
    ),
  );
}

class LoginPage extends StatefulWidget {
  const LoginPage({required this.onLogin, required this.busy, this.error, required this.driver});
  final Future<void> Function(String, String) onLogin;
  final bool busy;
  final String? error;
  final bool driver;
  @override
  State<LoginPage> createState() => _LoginPageState();
}

class _LoginPageState extends State<LoginPage> {
  final email = TextEditingController(), password = TextEditingController();
  @override
  void dispose() { email.dispose(); password.dispose(); super.dispose(); }
  @override
  Widget build(BuildContext context) => Scaffold(
    body: Center(child: SingleChildScrollView(
      padding: const EdgeInsets.all(24),
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 420),
        child: Card(child: Padding(
          padding: const EdgeInsets.all(22),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            const Icon(Icons.delivery_dining, size: 56, color: Color(0xff059669)),
            const SizedBox(height: 12),
            Text(widget.driver ? 'دخول المندوب' : 'دخول التاجر', style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w800)),
            const SizedBox(height: 18),
            TextField(controller: email, keyboardType: TextInputType.emailAddress, decoration: const InputDecoration(labelText: 'البريد الإلكتروني')),
            TextField(controller: password, obscureText: true, decoration: const InputDecoration(labelText: 'كلمة المرور')),
            if (widget.error != null) Padding(padding: const EdgeInsets.only(top: 12), child: Text(widget.error!, style: const TextStyle(color: Colors.red))),
            const SizedBox(height: 18),
            SizedBox(width: double.infinity, child: FilledButton(
              onPressed: widget.busy ? null : () => widget.onLogin(email.text, password.text),
              child: widget.busy ? const CircularProgressIndicator() : const Text('تسجيل الدخول'),
            )),
          ]),
        )),
      ),
    )),
  );
}