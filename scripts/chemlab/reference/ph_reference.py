# Independent reference pH solver: exact charge balance, ideal (activity = 1), 25 C, Kw=1e-14.
import math
Kw=1e-14
def solve(f):
    lo,hi=-1.0,15.0   # bisection on pH; f(H) decreasing in pH sense handled by sign check
    for _ in range(200):
        mid=(lo+hi)/2
        if f(10**-mid)>0: lo=mid
        else: hi=mid
    return (lo+hi)/2
def strong(ca,va,cb,vb):
    V=va+vb; A=ca*va/V; Na=cb*vb/V
    return solve(lambda H: H+Na-Kw/H-A)
def weak_mono(ca,va,Ka,cb,vb):
    V=va+vb; C=ca*va/V; Na=cb*vb/V
    return solve(lambda H: H+Na-Kw/H-C*Ka/(H+Ka))
def diprotic(ca,va,K1,K2,cb,vb):
    V=va+vb; C=ca*va/V; Na=cb*vb/V
    def f(H):
        D=H*H+K1*H+K1*K2
        return H+Na-Kw/H-C*(K1*H+2*K1*K2)/D
    return solve(f)
print("HCl 0.100M 25.00mL vs NaOH 0.100M")
for v in [0,12.5,24.0,24.9,25.0,25.1,26.0,35.0]: print(f"  {v:6.2f} mL  pH {strong(0.1,25,0.1,v):.2f}")
Ka=1.8e-5
print("CH3COOH 0.100M 25.00mL (Ka=1.8e-5) vs NaOH 0.100M")
for v in [0,12.5,25.0,26.0]: print(f"  {v:6.2f} mL  pH {weak_mono(0.1,25,Ka,0.1,v):.2f}")
K1,K2=10**-1.25,10**-4.27
print("H2C2O4 0.0400M 25.00mL (pKa1 1.25, pKa2 4.27) vs NaOH 0.100M; 2nd equiv at 20.00 mL")
for v in [0,10.0,19.0,20.0,21.0]: print(f"  {v:6.2f} mL  pH {diprotic(0.04,25,K1,K2,0.1,v):.2f}")
# stoichiometry references
M=2*1.008+2*12.011+4*15.999+2*(2*1.008+15.999)
print(f"M(H2C2O4.2H2O) = {M:.2f} g/mol; mass for 250.0 mL of 0.0400 M = {0.0400*0.250*M:.4f} g")
print(f"M(NaOH) = {22.990+15.999+1.008:.3f}; M(HCl)={1.008+35.45:.2f}")
print("c(NaOH) from 25.00 mL 0.0400 M oxalic, titre 20.00 mL:", 2*0.0400*25.00/20.00)
print("Dilution 0.500 M x 10.00 mL to 250.0 mL:", 0.5*10/250)
