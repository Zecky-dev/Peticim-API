# Firebase yapılandırması

Firestore kuralları ve indeksleri burada tutulur; deploy bu klasörden yapılır.

- `firestore.rules`: güncel kurallar (istemci yazmaları kapalı). Yalnızca API canlıyken, 1.1.0 yaygınlaşıp
  Remote Config `minimum_app_version` 1.1.0 olduktan sonra dağıtın.
- `firestore.rules.faz2`: geri dönüş kuralı (şu an prod'da yayında olan).
- `firestore.indexes.json`: indeksler (`reports.userId` collection group dahil; hesap silme için gerekir).

```bash
cd firebase
firebase deploy --only firestore:indexes --project <proje>
firebase deploy --only firestore:rules --project <proje>
```

Projeler: prod `peticim-63541`, dev `peticimtest`. Önce dev'de dene.
