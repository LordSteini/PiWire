"""Ephemeral live environment inputs; never mutate the saved drawing."""
import copy
import math
import dc_models
import functional_models
import protocol_models
from engine import number

FIELDS={'pot':'position','ldr':'illuminance','ntc':'temperature','ptc':'temperature',
        'photodiode':'illuminance','phototransistor':'illuminance','sensor':'outputVoltage',
        'tempSensor':'temperature','lightSensor':'illuminance'}


def schema(part):
    module=dc_models if part['model'] in dc_models.SPECS else functional_models if part['model'] in functional_models.SPECS else protocol_models
    return module


def values(circuit):
    return {p['id']:{FIELDS[p['model']]:p.get('parameters',{}).get(FIELDS[p['model']],schema(p).SPECS[p['model']][FIELDS[p['model']]][0])}
            for p in circuit.parts if p['model'] in FIELDS}


def apply(circuit,request):
    if not isinstance(request,dict) or set(request)!={'part','parameter','value'}:raise ValueError('Invalid live input request')
    part=next((p for p in circuit.parts if p['id']==request['part']),None)
    if not part or FIELDS.get(part['model'])!=request['parameter']:raise ValueError('Not an adjustable environment input')
    value=request['value']
    if type(value) not in (int,float) or not math.isfinite(value):raise ValueError('Live input must be a finite number')
    candidate=copy.deepcopy(part);candidate.setdefault('parameters',{})[request['parameter']]=value
    schema(part).prepare(candidate,number) # Includes effective resistance and temperature constraints.
    part['parameters']=candidate['parameters']
