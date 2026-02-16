import { create, fragment } from 'xmlbuilder2';
import { Order, OrderItem, Product, Ticket } from '@prisma/client';
import * as forge from 'node-forge';
import * as fs from 'fs';

// Tipos auxiliares para representar a venda completa
// Adicionando ticketInstances para a lógica de geração de XML
type OrderItemWithDetails = OrderItem & { 
  product?: Product | null; 
  Ticket?: Ticket | null 
  TicketInstance: any[]; // Simplificando para a lógica de geração
};
type FullOrder = Order & { OrderItem: OrderItemWithDetails[] };

const MOCK_EMITENTE = {
  CNPJ: '99999999000191', xNome: 'Aquario de Ubatuba LTDA',
  enderEmit: { xLgr: 'Rua Guarani', nro: '859', xBairro: 'Itagua', cMun: '3555406', xMun: 'Ubatuba', UF: 'SP', CEP: '11680-000', cPais: '1058', xPais: 'Brasil' },
  IE: '123456789012', CRT: '1',
};
const MOCK_TOTALS = { ICMS_ALIQUOTA: 18.0, ISS_ALIQUOTA: 5.0 };

export class FiscalEngine {
  private calcularICMS(valorBase: number): number {
    const valor = (valorBase * MOCK_TOTALS.ICMS_ALIQUOTA) / 100;
    return parseFloat(valor.toFixed(2));
  }
  private calcularISS(valorBase: number): number {
    const valor = (valorBase * MOCK_TOTALS.ISS_ALIQUOTA) / 100;
    return parseFloat(valor.toFixed(2));
  }
  public async gerarNfceXml(order: FullOrder): Promise<string> {
    const vBC = order.total;
    const vICMS = this.calcularICMS(vBC);
    const vISS = this.calcularISS(vBC);
    const vTrib = vICMS + vISS;
    const chaveDeAcesso = `NFe${'chave_acesso_a_ser_gerada'}`; // Placeholder
    const obj = {
      NFe: {
        '@xmlns': 'http://www.portalfiscal.inf.br/nfe',
        infNFe: {
          '@versao': '4.00', '@Id': chaveDeAcesso,
          ide: { cUF: '35', cNF: '12345678', natOp: 'VENDA', mod: '65', serie: '1', nNF: order.id.substring(0, 8), dhEmi: new Date().toISOString(), tpNF: '1', idDest: '1', cMunFG: MOCK_EMITENTE.enderEmit.cMun, tpImp: '4', tpEmis: '1', cDV: '1', tpAmb: '2', finNFe: '1', indFinal: '1', indPres: '1', procEmi: '0', verProc: '1.0.0' },
          emit: MOCK_EMITENTE,
          dest: { CPF: '', xNome: 'CONSUMIDOR NAO IDENTIFICADO' },
          det: order.OrderItem.map((item, index) => ({
            '@nItem': index + 1,
            prod: { cProd: item.productId || item.ticketId, cEAN: 'SEM GTIN', xProd: item.product?.name || item.Ticket?.name, NCM: '99', CFOP: '5102', uCom: 'UN', qCom: item.quantity, vUnCom: item.price, vProd: item.price * item.quantity, cEANTrib: 'SEM GTIN', uTrib: 'UN', qTrib: item.quantity, vUnTrib: item.price, indTot: '1' },
            imposto: { vTotTrib: this.calcularICMS(item.price * item.quantity) + this.calcularISS(item.price * item.quantity), ICMS: { ICMSSN102: { orig: '0', CSOSN: '102' } }, ISSQN: { vBC: item.price * item.quantity, vAliq: MOCK_TOTALS.ISS_ALIQUOTA, vISSQN: this.calcularISS(item.price * item.quantity), cMunFG: MOCK_EMITENTE.enderEmit.cMun, cListServ: '12.01', indISS: '1', indIncentivo: '2' } },
          })),
          total: {
            ICMSTot: { vBC: vBC, vICMS: vICMS, vICMSDeson: '0.00', vFCP: '0.00', vBCST: '0.00', vST: '0.00', vFCPST: '0.00', vFCPSTRet: '0.00', vProd: order.total, vFrete: '0.00', vSeg: '0.00', vDesc: '0.00', vII: '0.00', vIPI: '0.00', vIPIDevol: '0.00', vPIS: '0.00', vCOFINS: '0.00', vOutro: '0.00', vNF: order.total, vTotTrib: vTrib },
            ISSQNtot: { vServ: order.total, vBC: vBC, vISS: vISS, vPIS: '0.00', vCOFINS: '0.00', dCompet: new Date().toISOString().split('T')[0], vDeducao: '0.00', vOutro: '0.00', vDescIncond: '0.00', vDescCond: '0.00', vISSRet: '0.00', cRegTrib: '1' },
          },
          pag: { detPag: { tPag: '01', vPag: order.total } },
          infAdic: { infCpl: `Valor aproximado dos tributos: R$ ${vTrib.toFixed(2)} (Fonte: IBPT)` },
        },
      },
    };
    const doc = create({ version: '1.0', encoding: 'UTF-8' }, obj);
    return doc.end({ prettyPrint: true });
  }

  public async assinarNfceXml(xmlNaoAssinado: string, caminhoCertificado: string, senhaCertificado: string): Promise<string> {
    if (!fs.existsSync(caminhoCertificado)) {
      throw new Error(`Certificado digital não encontrado em: ${caminhoCertificado}`);
    }
    const pfxDer = fs.readFileSync(caminhoCertificado);
    const p12Asn1 = forge.asn1.fromDer(pfxDer.toString('binary'));
    const p12 = forge.pkcs12.pkcs12FromAsn1(p12Asn1, false, senhaCertificado);
    
    const certBags = p12.getBags({ bagType: forge.pki.oids.certBag });
    const keyBags = p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag });

    const certData = certBags[forge.pki.oids.certBag];
    const keyData = keyBags[forge.pki.oids.pkcs8ShroudedKeyBag];

    if (!certData || certData.length === 0 || !keyData || keyData.length === 0) {
      throw new Error('Certificado PFX inválido ou malformado. Não foi possível encontrar o certificado ou a chave privada.');
    }

    const cert = certData[0].cert;
    const privateKey = keyData[0].key;

    if (!cert || !privateKey) {
        throw new Error('Certificado ou chave privada nulos no PFX.');
    }
    
    const certPem = forge.pki.certificateToPem(cert);
    const x509 = certPem.replace(/-----BEGIN CERTIFICATE-----|-----END CERTIFICATE-----|\r|\n/g, '');

    const xmlDoc = fragment(xmlNaoAssinado);
    const infNFeNode = (xmlDoc.node as any).getElementsByTagName('infNFe')[0];
    const id = infNFeNode.getAttribute('Id');

    const md = forge.md.sha1.create();
    md.update(infNFeNode.toString(), 'utf8');
    const digestValue = forge.util.encode64(md.digest().bytes());

    const signedInfo = create({
      SignedInfo: {
        '@xmlns': 'http://www.w3.org/2000/09/xmldsig#',
        CanonicalizationMethod: { '@Algorithm': 'http://www.w3.org/TR/2001/REC-xml-c14n-20010315' },
        SignatureMethod: { '@Algorithm': 'http://www.w3.org/2000/09/xmldsig#rsa-sha1' },
        Reference: {
          '@URI': `#${id}`,
          Transforms: { Transform: [{ '@Algorithm': 'http://www.w3.org/2000/09/xmldsig#enveloped-signature' }, { '@Algorithm': 'http://www.w3.org/TR/2001/REC-xml-c14n-20010315' }] },
          DigestMethod: { '@Algorithm': 'http://www.w3.org/2000/09/xmldsig#sha1' },
          DigestValue: digestValue,
        },
      },
    });

    const signedInfoCanon = signedInfo.toString().replace('<SignedInfo xmlns="http://www.w3.org/2000/09/xmldsig#">', '<SignedInfo>');
    
    const signMd = forge.md.sha1.create();
    signMd.update(signedInfoCanon, 'utf8');
    
    const signature = privateKey.sign(signMd);
    const signatureValue = forge.util.encode64(signature);

    const signatureNode = create({
      Signature: {
        '@xmlns': 'http://www.w3.org/2000/09/xmldsig#',
        SignedInfo: signedInfo.node.firstChild,
        SignatureValue: signatureValue,
        KeyInfo: { X509Data: { X509Certificate: x509 } },
      },
    });

    (xmlDoc.node as any).appendChild(signatureNode.node);

    return xmlDoc.end({ prettyPrint: true });
  }
}
